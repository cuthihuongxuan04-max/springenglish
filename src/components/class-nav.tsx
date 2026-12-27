import Link from "next/link";
import type { Role } from "@/lib/roles";

const STUDENTS = "/teacher/classes";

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
      { label: "Chờ chấm", path: "/teacher/waiting", units: false },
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

// Menu bên trong một lớp của giáo viên, mỗi nhóm một hàng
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
  return (
    <nav
      aria-label="Menu của lớp"
      className="mb-8 flex flex-col gap-3 border-b border-accent-dark/10 pb-6 text-sm"
    >
      {groups.map(({ name, items }) => (
        <div
          key={name}
          className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3"
        >
          <span className="shrink-0 text-foreground/70 sm:w-24">{name}</span>
          <ul aria-label={name} className="flex flex-wrap gap-2">
            {items
              .filter(
                ({ units, teacherOnly }) =>
                  (units === undefined || units === Boolean(grade)) &&
                  (!teacherOnly || role === "teacher"),
              )
              .map(({ label, path }) => (
                <li key={path}>
                  <Link
                    href={
                      path === STUDENTS
                        ? `${path}/${classId}`
                        : `${path}?class=${classId}`
                    }
                    aria-current={path === current ? "page" : undefined}
                    className={`block rounded-xl border px-3 py-2 font-medium sm:px-4 ${
                      path === current
                        ? "border-accent-dark bg-accent-dark text-white"
                        : "border-accent-dark/20 text-accent-dark hover:bg-accent-dark/5"
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
