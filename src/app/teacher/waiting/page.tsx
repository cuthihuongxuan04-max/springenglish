import ClassNav from "@/components/class-nav";
import DueDate from "@/components/due-date";
import PageShell from "@/components/page-shell";
import WorkCard from "@/components/work-card";
import { requireTeacherClass } from "@/lib/auth";
import { countWaiting, loadWaiting } from "@/lib/waiting";

// Mọi bài đang chờ giáo viên chấm hoặc nhận xét trong một lớp
export default async function WaitingPage({
  searchParams,
}: PageProps<"/teacher/waiting">) {
  const { supabase, role, classRow } = await requireTeacherClass(
    (await searchParams).class,
    "lessons",
  );
  const items = await loadWaiting(supabase, classRow.id);

  return (
    <PageShell
      role={role}
      title={classRow.name}
      back={`/teacher/classes/${classRow.id}`}
    >
      <ClassNav
        role={role}
        classId={classRow.id}
        grade={classRow.grade}
        current="/teacher/waiting"
      />
      {!items ? (
        <p className="text-sm text-red-600">
          Không tải được danh sách, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          <h2 className="mb-3 font-medium">
            {items.length > 0
              ? `Bài chờ chấm (${countWaiting(items)})`
              : "Không còn bài nào chờ chấm"}
          </h2>
          <div className="flex flex-col gap-3">
            {items.map(({ id, kind, title, dueAt, count }) => (
              <WorkCard key={id} href={`/teacher/${kind}/${id}`}>
                <span className="block break-words font-medium">{title}</span>
                <span className="block text-sm text-foreground/70">
                  {kind === "homework" ? "Bài tập" : "Luyện nói"}
                </span>
                <DueDate dueAt={dueAt} />
                <span className="text-sm font-medium text-orange-700">
                  {count}{" "}
                  {kind === "homework" ? "bài chờ chấm" : "em chờ nhận xét"}
                </span>
              </WorkCard>
            ))}
          </div>
        </>
      )}
    </PageShell>
  );
}
