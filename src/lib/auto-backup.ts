import { backupName, backupSheets, type Backup } from "@/lib/backup";
import { sendMail } from "@/lib/email";
import type { SendResult } from "@/lib/student-mail";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildExcel } from "@/lib/xlsx";

function mailAccount() {
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  return user && password ? { user, password } : null;
}

// Đã cài đủ khóa để tự gửi chưa
export const canAutoBackUp = () =>
  Boolean(mailAccount() && process.env.SUPABASE_SECRET_KEY);

// Mỗi tuần gửi cho từng giáo viên một file Excel dữ liệu của chính người đó.
// Gửi xong mới ghi ngày, nên lỗi thì sáng hôm sau web gửi lại.
export async function sendBackups(): Promise<SendResult> {
  const account = mailAccount();
  const supabase = createAdminClient();
  if (!account || !supabase) return "off";

  const { data, error } = await supabase.rpc("teachers_to_back_up");
  if (error) throw new Error(error.message);
  const teachers = data as { id: string; email: string | null }[];

  let sent = 0;
  for (const { id, email } of teachers) {
    try {
      if (!email || !/^[^\s<>@]+@[^\s<>@]+$/.test(email)) {
        throw new Error("Giáo viên chưa có email hợp lệ");
      }
      const { data: backup, error: readError } = await supabase.rpc(
        "collect_backup",
        { p_teacher: id },
      );
      if (readError) throw new Error(readError.message);
      const excel = await buildExcel(backupSheets(backup as Backup));
      await sendMail(
        {
          to: [email],
          subject: "Bản sao lưu Spring English tuần này",
          text: [
            "Chào bạn,",
            "",
            "File Excel kèm thư này là bản sao lưu dữ liệu các lớp của bạn: học sinh, điểm danh, học phí, bài tập, bài làm, điểm và từ vựng. Không có video, ảnh, audio và file Word.",
            "",
            "Bạn không cần làm gì, chỉ cần giữ lại thư. File có thông tin riêng của học sinh và phụ huynh nên bạn đừng chuyển cho người khác nhé.",
            "",
            "Spring English",
          ].join("\n"),
          file: {
            name: `${backupName()}.xlsx`,
            type: excel.type,
            data: new Uint8Array(await excel.arrayBuffer()),
          },
        },
        account,
      );
      const { error: markError } = await supabase.rpc("mark_backup_sent", {
        p_teacher: id,
      });
      if (markError) throw new Error(markError.message);
      sent++;
    } catch (failure) {
      console.error("Không gửi được bản sao lưu:", failure);
    }
  }
  return { sent, failed: teachers.length - sent };
}
