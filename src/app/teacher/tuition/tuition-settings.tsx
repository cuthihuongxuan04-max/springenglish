import type { ReactNode } from "react";

// Cách thu, giá mỗi buổi, mã QR, số Zalo phụ huynh
export default function TuitionSettings({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      className="mt-6 rounded-2xl border border-accent-dark/20 px-4 py-3"
    >
      <summary className="cursor-pointer font-medium text-accent-dark">
        Cài đặt học phí
      </summary>
      <div className="mt-4 flex flex-col gap-6">{children}</div>
    </details>
  );
}
