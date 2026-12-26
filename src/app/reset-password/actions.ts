"use server";

import type { FormState } from "@/components/single-field-form";
import { sendPasswordReset } from "@/lib/password-reset";

// Người quên mật khẩu thì chưa đăng nhập, nên việc này không kiểm tra đăng nhập.
// Thư chỉ gửi tới đúng email của tài khoản và có giới hạn số lần.
export async function requestPasswordReset(
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  switch (await sendPasswordReset(email)) {
    case "sent":
      return {
        success: `Đã gửi thư tới ${email}. Bạn mở thư và bấm vào link để đặt mật khẩu mới. Không thấy thì xem trong mục Thư rác.`,
      };
    case "unknown":
      return {
        error: "Chưa có tài khoản nào dùng email này. Bạn kiểm tra lại nhé.",
      };
    case "wait":
      return {
        error:
          "Thư vừa được gửi rồi. Bạn xem lại hộp thư và mục Thư rác, hoặc thử lại sau ít phút.",
      };
    default:
      return { error: "Chưa gửi được thư, vui lòng thử lại sau ít phút." };
  }
}
