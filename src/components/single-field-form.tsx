"use client";

import { useActionState } from "react";

export type FormState = { error?: string; success?: string };

export default function SingleFieldForm({
  action,
  name,
  label,
  buttonLabel,
  maxLength,
  inputClassName = "",
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  name: string;
  label: string;
  buttonLabel: string;
  maxLength: number;
  inputClassName?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <label htmlFor={name} className="text-sm font-medium text-foreground/80">
        {label}
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id={name}
          name={name}
          required
          maxLength={maxLength}
          autoComplete="off"
          className={`min-w-0 flex-1 rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark ${inputClassName}`}
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Đang xử lý..." : buttonLabel}
        </button>
      </div>
      <p aria-live="polite" className="text-sm">
        {state.error && <span className="text-red-600">{state.error}</span>}
        {state.success && (
          <span className="text-accent-dark">{state.success}</span>
        )}
      </p>
    </form>
  );
}
