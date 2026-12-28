import Link from "next/link";
import DueDate from "@/components/due-date";
import FilterLinks from "@/components/filter-links";
import FoldedList from "@/components/folded-list";
import PageShell from "@/components/page-shell";
import { requireStudentClass, studentClassPath } from "@/lib/auth";
import {
  countStages,
  parseStage,
  stageLabels,
  skillLabels,
  submissionStatus,
  type SubmissionSummary,
} from "@/lib/homework";
import { homeworkLeft, sortByLeft, statusColor } from "@/lib/todo";

type AssignmentRow = {
  id: string;
  title: string;
  skill: string;
  stage: string;
  due_at: string;
  submissions: SubmissionSummary[];
};

export default async function StudentHomeworkPage({
  searchParams,
}: PageProps<"/student/homework">) {
  const params = await searchParams;
  const stage = parseStage(params.stage);
  const { supabase, studentClass } = await requireStudentClass(
    params.class,
    "lessons",
  );

  const { data: assignments, error } = await supabase
    .from("assignments")
    .select(
      "id, title, skill, stage, due_at, submissions(submitted_at, score, graded_at, returned_at, homework_state)",
    )
    .eq("class_id", studentClass.id)
    .order("due_at", { ascending: false })
    .overrideTypes<AssignmentRow[], { merge: false }>();

  const isLeft = (item: AssignmentRow) => homeworkLeft(item.submissions);
  const items = sortByLeft(
    (assignments ?? []).filter((item) => !stage || item.stage === stage),
    isLeft,
  );

  return (
    <PageShell
      role="student"
      title="Bài tập"
      back={studentClassPath(studentClass)}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      <div className="flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách bài tập, em tải lại trang nhé.
          </p>
        )}
        {assignments?.length === 0 && (
          <p className="text-sm text-foreground/70">Lớp chưa có bài tập nào.</p>
        )}
        {assignments && assignments.length > 0 && (
          <FilterLinks
            options={stageLabels}
            param="stage"
            path="/student/homework"
            classId={studentClass.id}
            selected={stage}
            counts={countStages(assignments)}
            left={countStages(assignments.filter(isLeft))}
          />
        )}
        {stage && items.length === 0 && !error && (
          <p className="text-sm text-foreground/70">Phần này chưa có bài.</p>
        )}
        <FoldedList>
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/student/homework/${item.id}`}
              className="rounded-2xl border border-accent-dark/20 px-4 py-3 hover:bg-accent-dark/5"
            >
              <span className="block break-words font-medium">
                {item.title}
              </span>
              <span className="block text-sm text-foreground/70">
                {stageLabels[item.stage]}, {skillLabels[item.skill]}
              </span>
              <DueDate dueAt={item.due_at} />
              <span
                className={`text-sm ${statusColor(
                  isLeft(item),
                  item.submissions.length > 0 ||
                    new Date(item.due_at) < new Date(),
                )}`}
              >
                {submissionStatus(item.due_at, item.submissions[0])}
              </span>
            </Link>
          ))}
        </FoldedList>
      </div>
    </PageShell>
  );
}
