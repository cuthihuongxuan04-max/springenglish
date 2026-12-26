"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { FormState } from "@/components/single-field-form";

// Nút hỏi lại trước khi làm. Có `href` thì làm xong chuyển sang trang đó.
export default function ConfirmButton({
  action,
  label,
  message,
  danger = false,
  href,
}: {
  action: () => Promise<FormState>;
  label: string;
  message?: string;
  danger?: boolean;
  href?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    if (message && !window.confirm(message)) return;
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) setError(result.error);
        else if (href) router.push(href);
      } catch {
        setError("Có lỗi xảy ra, vui lòng thử lại.");
      }
    });
  }

  return (
    <span className="inline-flex flex-col items-start gap-1 text-sm">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className={`rounded-full border px-4 py-2 font-medium disabled:opacity-60 ${
          danger
            ? "border-red-600/30 text-red-600 hover:bg-red-50"
            : "border-accent-dark/30 text-accent-dark hover:bg-accent-dark/5"
        }`}
      >
        {pending ? "Đang xử lý..." : label}
      </button>
      {error && (
        <span role="alert" className="text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}
