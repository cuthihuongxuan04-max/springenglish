"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { areaOf, type Area, type Role } from "@/lib/roles";

// Mục chưa có href là chức năng chưa làm: hiện mờ, chưa bấm được.
const sections: Record<
  Area,
  { label: string; href?: string; teacherOnly?: boolean; grade?: boolean }[]
> = {
  // Bài học và kết quả nằm trong từng lớp, xem class-nav.tsx
  teacher: [
    { label: "Lớp học", href: "/teacher" },
    { label: "Điểm danh", href: "/teacher/attendance" },
    { label: "Học phí", href: "/teacher/tuition", teacherOnly: true },
  ],
  student: [
    { label: "Lớp của em", href: "/student" },
    // Lớp THCS chỉ có Unit, lớp khác thì có các mục còn lại
    { label: "Học theo Unit", href: "/student/units", grade: true },
    { label: "Luyện nói", href: "/student/speaking", grade: false },
    { label: "Bài tập", href: "/student/homework", grade: false },
    { label: "Kết quả", href: "/student/results", grade: false },
  ],
};

export default function SectionNav({
  role,
  studentClass,
}: {
  role: Role;
  studentClass?: { id: string; grade: number | null };
}) {
  const pathname = usePathname();
  const items = sections[areaOf(role)].filter(
    (item) =>
      (!item.teacherOnly || role === "teacher") &&
      (item.grade === undefined || item.grade === Boolean(studentClass?.grade))
  );
  // Mục khớp dài nhất, để /teacher/attendance không làm sáng cả mục /teacher
  const active = items
    .map(({ href }) => href)
    .filter((href) => href && `${pathname}/`.startsWith(`${href}/`))
    .sort((a, b) => b!.length - a!.length)[0];

  return (
    <nav aria-label="Menu chính" className="mb-6">
      <ul className="flex flex-wrap gap-2 text-sm">
        {items.map(({ label, href }) => (
          <li key={label}>
            {href ? (
              <Link
                href={
                  studentClass && href !== "/student"
                    ? `${href}?class=${studentClass.id}`
                    : href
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
            ) : (
              <span className="block rounded-full bg-background px-4 py-2 text-foreground/60">
                {label} <span className="text-xs">(sắp có)</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
