import type { ReactNode } from "react";

export const inputClass =
  "min-w-0 rounded-xl border border-accent-dark/20 bg-card px-4 py-2 text-base font-normal text-foreground outline-none focus:border-accent-dark";

export default function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium text-foreground/80">
      {label}
      {children}
    </label>
  );
}
