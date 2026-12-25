import { createAdminClient } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/email";
import { formatDateTime, stageLabels } from "@/lib/homework";
import { shortName } from "@/lib/progress";

export type Warning = {
  assignment_id: string;
  student_id: string;
  number: number;
  late: boolean;
  // Bài nghe dưới 70%, còn phải điền lại script và xem hết lời giải
  unfinished: boolean;
  title: string;
  stage: string;
  due_at: string;
  class_id: string;
  class_name: string;
  email: string | null;
  full_name: string | null;
};

// Số thư gửi cùng lúc
const PARALLEL = 5;

// Các cảnh báo của một học sinh trong một lớp được gộp vào một thư
export function warningEmail(warnings: Warning[], siteUrl: string | null) {
  const { class_name: className, full_name: fullName } = warnings[0];
  const number = Math.max(...warnings.map((item) => item.number));
  const missing = warnings.filter((item) => !item.late);
  const unfinished = warnings.filter((item) => item.unfinished);
  const late = warnings.filter((item) => item.late && !item.unfinished);
  const problem =
    missing.length + unfinished.length === 0
      ? "nộp muộn BTVN"
      : late.length === 0
        ? "thiếu BTVN"
        : "thiếu và nộp muộn BTVN";
  const list = (items: Warning[], withLink: boolean) =>
    items.flatMap((item) => [
      `- ${item.title} (${stageLabels[item.stage]}, hạn ${formatDateTime(item.due_at)})`,
      ...(withLink && siteUrl
        ? [`  Làm bài tại: ${siteUrl}/student/homework/${item.assignment_id}`]
        : []),
    ]);

  return {
    subject: `Cảnh báo lần ${number}: ${problem}, lớp ${className}`,
    text: [
      `Chào ${shortName(fullName)},`,
      "",
      `Đây là cảnh báo ${problem} lần ${number} của em ở lớp ${className}.`,
      ...(missing.length > 0
        ? [
            "",
            "Bài em chưa nộp:",
            ...list(missing, true),
            "Em hãy hoàn thiện và nộp các bài này sớm nhất có thể nhé.",
          ]
        : []),
      ...(unfinished.length > 0
        ? [
            "",
            "Bài nghe em chưa hoàn thành:",
            ...list(unfinished, true),
            "Em hãy điền lại script và xem hết lời giải thì bài mới được tính là hoàn thành nhé.",
          ]
        : []),
      ...(late.length > 0
        ? [
            "",
            "Bài em nộp muộn:",
            ...list(late, false),
            "Lần sau em nhớ nộp trước hạn nhé.",
          ]
        : []),
      "",
      "Spring English",
    ].join("\n"),
  };
}

// Tìm và gửi các cảnh báo chưa gửi. Có only thì chỉ xét đúng bài của học sinh đó.
export async function sendHomeworkWarnings(only?: {
  assignmentId: string;
  studentId: string;
}): Promise<{ sent: number; failed: number } | "off"> {
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const supabase = createAdminClient();
  // Chưa gửi được thư thì cũng chưa đếm lần cảnh báo
  if (!user || !password || !supabase) return "off";

  const { data, error } = await supabase.rpc("collect_homework_warnings", {
    p_assignment_id: only?.assignmentId ?? null,
    p_student_id: only?.studentId ?? null,
  });
  if (error) throw new Error(error.message);

  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const groups = [
    ...Map.groupBy(
      data as Warning[],
      (item) => `${item.class_id}/${item.student_id}`
    ).values(),
  ];
  let sent = 0;
  for (let i = 0; i < groups.length; i += PARALLEL) {
    const results = await Promise.allSettled(
      groups.slice(i, i + PARALLEL).map(async (warnings) => {
        const { email, student_id: studentId } = warnings[0];
        if (!email || !/^[^\s<>@]+@[^\s<>@]+$/.test(email)) {
          throw new Error("Học sinh chưa có email hợp lệ");
        }
        await sendMail(
          {
            to: [email],
            ...warningEmail(warnings, domain ? `https://${domain}` : null),
          },
          { user, password }
        );
        const { error: markError } = await supabase.rpc(
          "mark_homework_warnings_sent",
          {
            p_student_id: studentId,
            p_assignment_ids: warnings.map((item) => item.assignment_id),
          }
        );
        if (markError) throw new Error(markError.message);
      })
    );
    for (const result of results) {
      if (result.status === "fulfilled") sent++;
      else console.error("Không gửi được cảnh báo BTVN:", result.reason);
    }
  }
  return { sent, failed: groups.length - sent };
}
