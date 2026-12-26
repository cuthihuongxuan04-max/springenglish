import { sendMail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export type ResetResult = "sent" | "unknown" | "wait" | "failed";

// Gửi bằng hộp thư của web, vì thư có sẵn của Supabase bị giới hạn vài thư mỗi giờ
export async function sendPasswordReset(email: string): Promise<ResetResult> {
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(email)) return "unknown";
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  // Địa chỉ web lấy từ Vercel, không lấy từ trình duyệt vì có thể bị giả
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const supabase = createAdminClient();
  if (!user || !password || !domain || !supabase) {
    console.error("Chưa cài đủ hộp thư gửi để đặt lại mật khẩu");
    return "failed";
  }

  try {
    const { data: claim, error: claimError } = await supabase.rpc(
      "claim_password_reset",
      { p_email: email },
    );
    if (claimError) throw claimError;
    if (claim !== "ok") return claim === "wait" ? "wait" : "unknown";

    const { data, error } = await supabase.auth.admin.generateLink({
      type: "recovery",
      email,
    });
    if (error) throw error;

    await sendMail(
      {
        to: [email],
        subject: "Đặt lại mật khẩu Spring English",
        text: [
          "Chào bạn,",
          "",
          "Bạn vừa yêu cầu đặt lại mật khẩu Spring English. Bấm vào link này để đặt mật khẩu mới:",
          // Mã nằm sau dấu # nên không bị gửi lên máy chủ hay lưu trong nhật ký
          `https://${domain}/reset-password#${data.properties.hashed_token}`,
          "",
          "Link chỉ dùng được một lần, trong vòng 1 giờ. Đừng gửi link này cho người khác.",
          "Nếu bạn không yêu cầu thì cứ bỏ qua thư này, mật khẩu cũ vẫn dùng bình thường.",
          "",
          "Spring English",
        ].join("\n"),
      },
      { user, password },
    );
    return "sent";
  } catch (error) {
    console.error("Không gửi được thư đặt lại mật khẩu:", error);
    return "failed";
  }
}
