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
    <div className="flex flex-wrap items-center rounded-2xl border border-accent-dark/20 sm:flex-nowrap">
      <Link
        href={href}
        className="min-w-0 flex-1 basis-3/5 rounded-2xl px-4 py-3 hover:bg-accent-dark/5"
      >
        {children}
      </Link>
      {tools && <div className="ml-auto px-3 py-2">{tools}</div>}
    </div>
  );
}
