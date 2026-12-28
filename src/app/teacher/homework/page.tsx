import ActionForm from "@/components/action-form";
import HomeworkMode from "@/components/homework-mode";
import DueDate from "@/components/due-date";
import Field, { inputClass } from "@/components/field";
import FilterLinks from "@/components/filter-links";
import FoldedList from "@/components/folded-list";
import ClassNav from "@/components/class-nav";
import PageShell from "@/components/page-shell";
import WorkCard from "@/components/work-card";
import WorkTools from "@/components/work-tools";
import { requireTeacherClass } from "@/lib/auth";
import {
  countStages,
  isUnfinished,
  parseStage,
  skillLabels,
  stageLabels,
  type HomeworkState,
} from "@/lib/homework";
import { createAssignment } from "./actions";

// AI soạn lời giải tiếp sau khi đã giao bài xong
export const maxDuration = 300;

type AssignmentRow = {
  id: string;
  title: string;
  skill: string;
  stage: string;
  due_at: string;
  classes: { class_members: { student_id: string }[] };
  submissions: {
    student_id: string;
    graded_at: string | null;
    returned_at: string | null;
    homework_state: HomeworkState;
  }[];
};

export default async function TeacherHomeworkPage({
  searchParams,
}: PageProps<"/teacher/homework">) {
  const params = await searchParams;
  const stage = parseStage(params.stage);
  const { supabase, role, classRow } = await requireTeacherClass(
    params.class,
    "lessons",
  );

  const { data: assignments, error } = await supabase
    .from("assignments")
    .select(
      "id, title, skill, stage, due_at, classes(class_members(student_id)), submissions(student_id, graded_at, returned_at, homework_state)",
    )
    .eq("class_id", classRow.id)
    .order("due_at", { ascending: false })
    .overrideTypes<AssignmentRow[], { merge: false }>();

  const items = (assignments ?? []).filter(
    (item) => !stage || item.stage === stage,
  );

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
        current="/teacher/homework"
      />
      <details className="rounded-2xl border border-accent-dark/20 px-4 py-3">
        <summary className="cursor-pointer font-medium text-accent-dark">
          Giao bài mới
        </summary>
        <div className="mt-4">
          <ActionForm
            action={createAssignment}
            buttonLabel="Giao bài"
            upload={{
              label:
                "File gửi kèm khác cho học sinh (audio, Word, PDF, ảnh), không bắt buộc. Học sinh mở được file này nên đừng chọn file có đáp án.",
              audio: true,
              folder: "assignment",
            }}
            resetOnSuccess
          >
            <input type="hidden" name="classId" value={classRow.id} />
            <Field label="Tên bài">
              <input
                name="title"
                required
                maxLength={200}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
            <Field label="Phần (Pre-class và Post-class thì web gửi email báo học sinh)">
              <select
                name="stage"
                required
                defaultValue=""
                className={inputClass}
              >
                <option value="" disabled>
                  Chọn phần
                </option>
                {Object.entries(stageLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex flex-col gap-4 sm:flex-row">
              <Field label="Kỹ năng">
                <select
                  name="skill"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    Chọn kỹ năng
                  </option>
                  {Object.entries(skillLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Hạn nộp">
                <input
                  type="datetime-local"
                  name="dueAt"
                  required
                  className={inputClass}
                />
              </Field>
            </div>
            <Field label="Hướng dẫn">
              <textarea
                name="instructions"
                rows={4}
                maxLength={10000}
                className={inputClass}
              />
            </Field>
            <HomeworkMode />
          </ActionForm>
        </div>
      </details>

      <div className="mt-6 flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách bài tập, vui lòng tải lại trang.
          </p>
        )}
        {assignments?.length === 0 && (
          <p className="text-sm text-foreground/70">Chưa có bài tập nào.</p>
        )}
        {assignments && assignments.length > 0 && (
          <FilterLinks
            options={stageLabels}
            param="stage"
            path="/teacher/homework"
            classId={classRow.id}
            selected={stage}
            counts={countStages(assignments)}
          />
        )}
        {stage && items.length === 0 && !error && (
          <p className="text-sm text-foreground/70">Phần này chưa có bài.</p>
        )}
        <FoldedList>
          {items.map((item) => {
            const members = item.classes.class_members;
            // Em đã nghỉ học thì không còn chờ chấm
            const ungraded = item.submissions.filter(
              (s) =>
                !s.graded_at &&
                !s.returned_at &&
                members.some((member) => member.student_id === s.student_id),
            ).length;
            const unfinished = item.submissions.filter(isUnfinished).length;
            return (
              <WorkCard
                key={item.id}
                href={`/teacher/homework/${item.id}`}
                tools={
                  <WorkTools
                    kind="homework"
                    id={item.id}
                    classId={classRow.id}
                    title={item.title}
                    done={item.submissions.length}
                    editHref={`/teacher/homework/${item.id}?edit=1`}
                  />
                }
              >
                <span className="block break-words font-medium">
                  {item.title}
                </span>
                <span className="block text-sm text-foreground/70">
                  {stageLabels[item.stage]}, {skillLabels[item.skill]}
                </span>
                <DueDate dueAt={item.due_at} />
                <span className="text-sm text-accent-dark">
                  Đã nộp {item.submissions.length}/{members.length}
                  {ungraded > 0 && `, ${ungraded} bài chờ chấm`}
                  {unfinished > 0 && `, ${unfinished} em chưa hoàn thành`}
                </span>
              </WorkCard>
            );
          })}
        </FoldedList>
      </div>
    </PageShell>
  );
}
