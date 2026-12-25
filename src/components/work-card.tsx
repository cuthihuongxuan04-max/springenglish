import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// Một bài trong danh sách: bấm vào thẻ để mở bài, tools là các nút nằm trong thẻ
export default function WorkCard({
  href,
  tools,
  children,
}: {
  href: ComponentProps<typeof Link>["href"];
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-accent-dark/20 sm:flex-row sm:items-center">
      <Link
        href={href}
        className="min-w-0 flex-1 rounded-2xl px-4 py-3 hover:bg-accent-dark/5"
      >
        {children}
      </Link>
      {tools && <div className="px-4 pb-3 sm:py-3">{tools}</div>}
    </div>
  );
}
