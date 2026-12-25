import Link from "next/link";

const students = { label: "Học sinh", path: "/teacher/classes" };
const ranking = { label: "Bảng xếp hạng", path: "/teacher/ranking" };
const results = { label: "Kết quả", path: "/teacher/results" };

// Lớp THCS chỉ học theo Unit, các lớp khác thì có luyện nói và bài tập
const sections = {
  units: [
    students,
    { label: "Học theo Unit", path: "/teacher/units" },
    ranking,
    results,
  ],
  lessons: [
    students,
    { label: "Luyện nói", path: "/teacher/lessons" },
    { label: "Bài tập", path: "/teacher/homework" },
    ranking,
    results,
  ],
};

// Menu bên trong một lớp của giáo viên
export default function ClassNav({
  classId,
  grade,
  current,
}: {
  classId: string;
  grade: number | null;
  current: string;
}) {
  return (
    <nav aria-label="Menu của lớp" className="mb-6">
      <ul className="flex flex-wrap gap-2 text-sm">
        {sections[grade ? "units" : "lessons"].map(({ label, path }) => (
          <li key={path}>
            <Link
              href={
                path === students.path
                  ? `${path}/${classId}`
                  : `${path}?class=${classId}`
              }
              aria-current={path === current ? "page" : undefined}
              className={`block rounded-xl border px-4 py-2 font-medium ${
                path === current
                  ? "border-accent-dark bg-accent-dark/10 text-accent-dark"
                  : "border-accent-dark/20 text-foreground/70"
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
