"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import AuthCard, { authButtonClass } from "@/components/auth-card";
import Field, { inputClass } from "@/components/field";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordForm() {
  const [error, setError] = useState<string>();
  const [state, setState] = useState<"form" | "saving" | "expired" | "done">(
    "form",
  );
  // Link chỉ dùng được một lần: đã nhận rồi thì lần bấm sau chỉ còn lưu mật khẩu
  const accepted = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("again")) {
      setError("Hai ô mật khẩu chưa giống nhau.");
      return;
    }
    setError(undefined);
    setState("saving");

    const { auth } = createClient();
    if (!accepted.current) {
      const token = window.location.hash.slice(1);
      const { error: linkError } = token
        ? await auth.verifyOtp({ type: "recovery", token_hash: token })
        : { error: { status: 403 } };
      if (linkError) {
        // 401, 403, 404 là link hỏng, còn lại là lỗi mạng hoặc máy chủ bận
        if ([400, 401, 403, 404].includes(linkError.status ?? 0)) {
          setState("expired");
        } else {
          setError("Có lỗi xảy ra, vui lòng thử lại.");
          setState("form");
        }
        return;
      }
      accepted.current = true;
    }

    const { error: saveError } = await auth.updateUser({ password });
    // Trùng mật khẩu cũ thì cũng coi như xong
    if (saveError && saveError.code !== "same_password") {
      setError(
        saveError.code === "weak_password"
          ? "Mật khẩu này quá dễ đoán, bạn chọn mật khẩu khác nhé."
          : "Chưa lưu được mật khẩu, vui lòng thử lại.",
      );
      setState("form");
      return;
    }
    // Thoát khỏi các máy khác đang đăng nhập tài khoản này
    await auth.signOut({ scope: "others" });
    setState("done");
  }

  if (state === "expired") {
    return (
      <AuthCard title="Link không dùng được">
        <p role="alert" className="text-sm">
          Link đã hết hạn hoặc đã được dùng rồi. Bạn xin link mới nhé.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Link href="/student/forgot-password" className={authButtonClass}>
            Học sinh xin link mới
          </Link>
          <Link href="/teacher/forgot-password" className={authButtonClass}>
            Giáo viên, trợ giảng xin link mới
          </Link>
        </div>
      </AuthCard>
    );
  }

  if (state === "done") {
    return (
      <AuthCard title="Đã đổi mật khẩu">
        <p role="status" className="mb-6 text-center text-sm">
          Lần sau bạn đăng nhập bằng mật khẩu mới nhé.
        </p>
        {/* Trang học sinh tự chuyển giáo viên và trợ giảng về đúng khu */}
        <Link href="/student" className={`block ${authButtonClass}`}>
          Vào Spring English
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Đặt mật khẩu mới">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label="Mật khẩu mới (ít nhất 6 ký tự)">
          <input
            type="password"
            name="password"
            required
            minLength={6}
            autoComplete="new-password"
            className={inputClass}
          />
        </Field>
        <Field label="Nhập lại mật khẩu mới">
          <input
            type="password"
            name="again"
            required
            minLength={6}
            autoComplete="new-password"
            className={inputClass}
          />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={state === "saving"}
          className={authButtonClass}
        >
          {state === "saving" ? "Đang lưu..." : "Lưu mật khẩu mới"}
        </button>
      </form>
    </AuthCard>
  );
}
