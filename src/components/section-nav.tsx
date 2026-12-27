"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Lớp THCS chỉ có Unit (grade: true), lớp khác thì có luyện nói, bài tập và kết quả
const sections: { label: string; href: string; grade?: boolean }[] = [
  { label: "Lớp của em", href: "/student" },
  { label: "Học theo Unit", href: "/student/units", grade: true },
  { label: "Luyện nói", href: "/student/speaking", grade: false },
  { label: "Bài tập", href: "/student/homework", grade: false },
  { label: "Từ vựng", href: "/student/vocabulary" },
  { label: "Tài liệu", href: "/student/documents" },
  { label: "Kết quả", href: "/student/results", grade: false },
  { label: "Thông báo", href: "/student/news" },
];

// Menu của học sinh khi đã vào một lớp. Menu của giáo viên ở class-nav.tsx
export default function SectionNav({
  studentClass,
}: {
  studentClass: { id: string; grade: number | null };
}) {
  const pathname = usePathname();
  const items = sections.filter(
    ({ grade }) => grade === undefined || grade === Boolean(studentClass.grade),
  );
  // Mục khớp dài nhất, để /student/homework không làm sáng cả mục /student
  const active = items
    .map(({ href }) => href)
    .filter((href) => `${pathname}/`.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  // Điện thoại: menu một hàng vuốt ngang, tự kéo mục đang mở vào giữa
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = list.current;
    const current = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !current) return;
    const box = current.getBoundingClientRect();
    const outer = row.getBoundingClientRect();
    row.scrollLeft += box.left + box.width / 2 - (outer.left + outer.width / 2);
  }, [active]);

  return (
    <nav aria-label="Menu chính" className="-mx-5 mb-6 sm:mx-0">
      <ul
        ref={list}
        className="flex gap-2 overflow-x-auto px-5 text-sm [scrollbar-width:none] sm:flex-wrap sm:px-0"
      >
        {items.map(({ label, href }) => (
          <li key={href} className="shrink-0">
            <Link
              href={
                href === "/student" ? href : `${href}?class=${studentClass.id}`
              }
              aria-current={href === active ? "page" : undefined}
              className={`block rounded-full px-4 py-2 font-medium ${
                href === active
                  ? "bg-accent-dark text-white"
                  : "bg-background text-accent-dark"
              }`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
