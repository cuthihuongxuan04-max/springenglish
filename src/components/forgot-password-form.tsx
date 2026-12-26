"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/app/reset-password/actions";
import AuthCard, { authButtonClass } from "@/components/auth-card";
import Field, { inputClass } from "@/components/field";
import type { Area } from "@/lib/roles";

export default function ForgotPasswordForm({ area }: { area: Area }) {
  const [state, formAction, pending] = useActionState(requestPasswordReset, {});

  return (
    <AuthCard title="Quên mật khẩu">
      {state.success ? (
        <p role="status" className="text-sm [overflow-wrap:anywhere]">
          {state.success}
        </p>
      ) : (
        <form action={formAction} className="flex flex-col gap-4">
          <Field label="Email của bạn">
            <input
              type="email"
              name="email"
              required
              maxLength={200}
              autoComplete="email"
              className={inputClass}
            />
          </Field>
          {state.error && (
            <p role="alert" className="text-sm text-red-600">
              {state.error}
            </p>
          )}
          <button type="submit" disabled={pending} className={authButtonClass}>
            {pending ? "Đang gửi..." : "Gửi link đặt mật khẩu mới"}
          </button>
        </form>
      )}
      <p className="mt-6 text-center text-sm">
        <Link href={`/${area}/login`} className="font-medium text-accent-dark">
          Về trang đăng nhập
        </Link>
      </p>
    </AuthCard>
  );
}
