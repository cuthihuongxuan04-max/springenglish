import Link from "next/link";
import { Suspense } from "react";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { countWaiting, loadWaiting } from "@/lib/waiting";

const STUDENTS = "/teacher/classes";
const WAITING = "/teacher/waiting";

// Lớp THCS (units: true) chỉ học theo Unit, không điểm danh và không thu học phí.
// Trợ giảng không xem học phí và thông tin lớp.
type Item = {
  label: string;
  path: string;
  units?: boolean;
  teacherOnly?: boolean;
};

const groups: { name: string; items: Item[] }[] = [
  {
    name: "Quản lý lớp",
    items: [
      { label: "Học sinh", path: STUDENTS },
      { label: "Điểm danh", path: "/teacher/attendance", units: false },
      {
        label: "Học phí",
        path: "/teacher/tuition",
        units: false,
        teacherOnly: true,
      },
      { label: "Thông báo", path: "/teacher/news" },
      { label: "Thông tin lớp", path: "/teacher/info", teacherOnly: true },
    ],
  },
  {
    name: "Bài học",
    items: [
      { label: "Học theo Unit", path: "/teacher/units", units: true },
      { label: "Luyện nói", path: "/teacher/lessons", units: false },
      { label: "Bài tập", path: "/teacher/homework", units: false },
      { label: "Từ vựng", path: "/teacher/vocabulary" },
      { label: "Tài liệu", path: "/teacher/documents" },
    ],
  },
  {
    name: "Thành tích",
    items: [
      { label: "Kết quả", path: "/teacher/results" },
      { label: "Bảng xếp hạng", path: "/teacher/ranking" },
    ],
  },
];

// Chỉ hiện khi có bài chờ chấm, nên không cần một mục riêng trong menu
async function WaitingLink({ classId }: { classId: string }) {
  const items = await loadWaiting(await createClient(), classId);
  const count = countWaiting(items ?? []);
  if (count === 0) return null;
  return (
    <Link
      href={`${WAITING}?class=${classId}`}
      className="rounded-full bg-orange-100 px-4 py-2 font-medium text-orange-800 hover:bg-orange-200"
    >
      {count} bài chờ chấm
    </Link>
  );
}

// Menu bên trong một lớp của giáo viên: hàng trên là các nhóm, hàng dưới chỉ là
// các mục của nhóm đang mở
export default function ClassNav({
  role,
  classId,
  grade,
  current,
}: {
  role: Role;
  classId: string;
  grade: number | null;
  current: string;
}) {
  const shown = groups.map(({ name, items }) => ({
    name,
    items: items.filter(
      ({ units, teacherOnly }) =>
        (units === undefined || units === Boolean(grade)) &&
        (!teacherOnly || role === "teacher"),
    ),
  }));
  const open =
    shown.find(({ items }) => items.some(({ path }) => path === current)) ??
    // Trang Chờ chấm
    shown[1];
  const linkTo = (path: string) =>
    path === STUDENTS ? `${path}/${classId}` : `${path}?class=${classId}`;

  return (
    <nav aria-label="Menu của lớp" className="mb-8 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-accent-dark/20 sm:border-b">
        <ul className="flex w-full gap-5 border-b border-accent-dark/20 text-base sm:w-auto sm:gap-8 sm:border-b-0">
          {shown.map((group) => (
            <li key={group.name}>
              <Link
                href={linkTo(group.items[0].path)}
                aria-current={group === open ? "true" : undefined}
                className={`-mb-px block border-b-[3px] py-2.5 ${
                  group === open
                    ? "border-accent-dark font-semibold text-accent-dark"
                    : "border-transparent text-foreground/70 hover:text-accent-dark"
                }`}
              >
                {group.name}
              </Link>
            </li>
          ))}
        </ul>
        {!grade && current !== WAITING && (
          <Suspense>
            <WaitingLink classId={classId} />
          </Suspense>
        )}
      </div>
      <ul aria-label={open.name} className="mt-3 flex flex-wrap sm:gap-1">
        {open.items.map(({ label, path }) => (
          <li key={path}>
            <Link
              href={linkTo(path)}
              aria-current={path === current ? "page" : undefined}
              className={`block rounded-full px-2 py-2 font-medium sm:px-4 ${
                path === current
                  ? "bg-accent/40 text-accent-dark"
                  : "text-foreground/70 hover:bg-accent-dark/5 hover:text-accent-dark"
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
