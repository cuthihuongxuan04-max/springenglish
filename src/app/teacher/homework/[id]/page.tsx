import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import AiGradeButton from "@/components/ai-grade-button";
import AiGradeResult from "@/components/ai-grade-result";
import AiKeyField from "@/components/ai-key-field";
import AnswerKeyField from "@/components/answer-key-field";
import { AnswerReview } from "@/components/answer-sheet";
import EditAssignment from "@/components/edit-assignment";
import FileLinks from "@/components/file-links";
import GradeFields from "@/components/grade-fields";
import GuideField from "@/components/guide-field";
import EssayMarker from "@/components/essay-marker";
import { EssayVersions } from "@/components/essay-review";
import HardQuestions from "@/components/hard-questions";
import PageShell from "@/components/page-shell";
import ReviewDueForm from "@/components/review-due-form";
import VideoGapField from "@/components/video-gap-field";
import { VideoGapReview } from "@/components/video-gaps";
import WorksheetField from "@/components/worksheet-field";
import WorksheetReview from "@/components/worksheet-review";
import WorkTabs from "@/components/work-tabs";
import WorkPhotos from "@/components/work-photos";
import WorkTools from "@/components/work-tools";
import { formatAnswerKey, type Question } from "@/lib/answer-key";
import { requireArea } from "@/lib/auth";
import {
  hasContent,
  questionLabels,
  splitScripts,
  type SavedGuide,
  type ScriptPractice,
} from "@/lib/guide";
import {
  formatDateTime,
  isUnfinished,
  linkFiles,
  skillLabels,
  stageLabels,
  submissionStatus,
  type AiGrade,
  type StoredFile,
  type Submission,
} from "@/lib/homework";
import { aiGradingEnabled } from "@/lib/homework-ai";
import { exercisesOf, sheetExercises, type Sheet } from "@/lib/worksheet";
import { hardQuestions } from "@/lib/hard-questions";
import {
  gradeSubmission,
  saveAiKey,
  saveAnswerKey,
  saveWorksheet,
} from "../actions";

// AI đọc một bài dài có thể mất vài phút
export const maxDuration = 300;

type AssignmentDetail = {
  id: string;
  class_id: string;
  title: string;
  instructions: string;
  skill: string;
  stage: string;
  due_at: string;
  review_due_at: string | null;
  files: StoredFile[];
  questions: Question[];
  sheet: Sheet | null;
  classes: { name: string };
  assignment_ai_keys: { content: string } | null;
  submissions: (Submission & {
    submission_ai_grades: { result: AiGrade; created_at: string } | null;
  })[];
};

type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

export default async function TeacherAssignmentPage({
  params,
  searchParams,
}: PageProps<"/teacher/homework/[id]">) {
  const [{ id }, { edit }] = await Promise.all([params, searchParams]);
  const { supabase, role } = await requireArea("teacher");

  const { data: assignment } = await supabase
    .from("assignments")
    .select(
      "id, class_id, title, instructions, skill, stage, due_at, review_due_at, files, classes(name), questions, sheet, submissions(id, student_id, content, files, submitted_at, score, feedback, graded_at, answers, results, homework_state, essay_marks, returned_at, revised_at, essay_versions(number, content, marks, score, feedback), submission_ai_grades(result, created_at)), assignment_ai_keys(content)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<AssignmentDetail, { merge: false }>();

  if (!assignment) {
    notFound();
  }

  const [
    { data: members, error },
    { data: savedKey },
    links,
    { data: guide },
    { data: practices },
  ] = await Promise.all([
    supabase
      .from("class_members")
      .select("student_id, profiles(full_name, email)")
      .eq("class_id", assignment.class_id)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    supabase
      .from("assignment_keys")
      .select("answers")
      .eq("assignment_id", id)
      .maybeSingle()
      .overrideTypes<{ answers: string[][] }, { merge: false }>(),
    linkFiles(supabase, [
      ...assignment.files,
      ...assignment.submissions.flatMap((item) => item.files),
    ]),
    supabase
      .from("assignment_guides")
      .select("script, items, ready, updated_at")
      .eq("assignment_id", id)
      .maybeSingle()
      .overrideTypes<SavedGuide, { merge: false }>(),
    supabase
      .from("script_practices")
      .select("student_id, results")
      .eq("assignment_id", id)
      .overrideTypes<
        (Pick<ScriptPractice, "results"> & { student_id: string })[],
        { merge: false }
      >(),
  ]);

  const keyText = formatAnswerKey(
    assignment.questions,
    savedKey?.answers ?? [],
  );

  // Bài xem video điền từ
  const video = assignment.sheet?.video;
  const nameOf = (studentId: string) => {
    const profile = members?.find(
      (member) => member.student_id === studentId,
    )?.profiles;
    return profile?.full_name ?? profile?.email ?? undefined;
  };
  const hard = hardQuestions(
    assignment,
    // Em đã rời lớp thì không tính nữa
    assignment.submissions.filter(({ student_id }) => nameOf(student_id)),
    savedKey?.answers ?? [],
    nameOf,
  );

  const solution = guide?.items.some(hasContent)
    ? {
        items: guide.items,
        labels: questionLabels(assignment.questions, exercisesOf(assignment)),
      }
    : undefined;

  const savedSheet = assignment.sheet && {
    sheet: assignment.sheet,
    key: assignment.questions.map(({ section, label }, index) => ({
      section,
      label,
      accepted: savedKey?.answers[index] ?? [],
    })),
  };

  // Bài làm trên web thì web đã tự chấm, không có file nào cho AI đọc
  const useAi = aiGradingEnabled() && !assignment.sheet;
  // Học sinh nộp lại thì kết quả AI chấm bài cũ không còn đúng
  const aiGradeOf = ({
    submission_ai_grades: ai,
    submitted_at,
    revised_at,
  }: AssignmentDetail["submissions"][number]) =>
    ai && new Date(ai.created_at) > new Date(revised_at ?? submitted_at)
      ? ai
      : null;
  const waiting = assignment.submissions.filter(
    (item) =>
      !item.graded_at &&
      !item.returned_at &&
      !aiGradeOf(item) &&
      (item.files.length > 0 || item.content),
  );

  // Em đã nộp xếp trước
  const submitted = new Set(
    assignment.submissions.map((item) => item.student_id),
  );
  const sortedMembers = members?.toSorted(
    (a, b) =>
      Number(submitted.has(b.student_id)) - Number(submitted.has(a.student_id)),
  );

  return (
    <PageShell
      role={role}
      title={assignment.title}
      back={`/teacher/homework?class=${assignment.class_id}&stage=${assignment.stage}`}
      subtitle={`${assignment.classes.name}, ${stageLabels[assignment.stage]}, ${skillLabels[assignment.skill]}`}
      dueAt={assignment.due_at}
    >
      <WorkTabs
        reviewLabel="Bài nộp và nhận xét"
        reviewNote={`${assignment.submissions.length}/${members?.length ?? 0} em đã nộp`}
        openTask={edit === "1"}
        review={
          <>
            {useAi && assignment.submissions.length > 1 && (
              <div className="mb-3 empty:hidden">
                <AiGradeButton
                  submissionIds={waiting.map((item) => item.id)}
                  label={`AI chấm thử ${waiting.length} bài`}
                />
              </div>
            )}
            {error && (
              <p className="text-sm text-red-600">
                Không tải được danh sách học sinh, vui lòng tải lại trang.
              </p>
            )}
            {members?.length === 0 && (
              <p className="text-sm text-foreground/70">
                Lớp này chưa có học sinh nào.
              </p>
            )}
            {hard.length > 0 && (
              <details className="mb-4 rounded-2xl border border-accent-dark/20 px-4 py-3">
                <summary className="cursor-pointer font-medium text-accent-dark">
                  Câu cả lớp hay sai
                </summary>
                <div className="mt-3">
                  <HardQuestions items={hard} />
                </div>
              </details>
            )}
            {assignment.submissions.length > 0 && (
              <p className="mb-3 text-sm text-foreground/70">
                Bấm vào tên học sinh để xem bài và chấm điểm.
              </p>
            )}
            <ul className="flex flex-col gap-3">
              {sortedMembers?.map((member) => {
                const submission = assignment.submissions.find(
                  (item) => item.student_id === member.student_id,
                );
                const ai = submission && aiGradeOf(submission);
                const practice = practices?.find(
                  (item) => item.student_id === member.student_id,
                );
                const unfinished = isUnfinished(submission);
                // Chưa chấm thì điền sẵn điểm AI để giáo viên sửa rồi lưu
                const draft = submission?.graded_at ? null : ai?.result;
                const heading = (
                  <span className="inline-block max-w-[calc(100%-2rem)] align-top">
                    <span className="block break-words font-medium">
                      {member.profiles?.full_name ?? member.profiles?.email}
                    </span>
                    <span className="block text-sm font-normal text-foreground/70">
                      {submissionStatus(assignment.due_at, submission)}
                      {submission &&
                        `, lúc ${formatDateTime(submission.submitted_at)}`}
                    </span>
                    {(practice || unfinished) && (
                      <span
                        className={`block text-sm font-normal ${unfinished ? "text-red-600" : "text-accent-dark"}`}
                      >
                        {practice
                          ? `Điền lại script đúng ${practice.results.filter(Boolean).length}/${practice.results.length} chỗ, ${
                              unfinished
                                ? "chưa xem hết lời giải"
                                : "đã xem hết lời giải"
                            }`
                          : "Chưa điền lại script"}
                      </span>
                    )}
                  </span>
                );
                return (
                  <li
                    key={member.student_id}
                    className="rounded-2xl border border-accent-dark/20 px-4 py-3"
                  >
                    {submission ? (
                      <details
                        data-waiting={
                          (!submission.graded_at && !submission.returned_at) ||
                          undefined
                        }
                        className="scroll-mt-24"
                      >
                        <summary className="cursor-pointer">{heading}</summary>
                        <div className="mt-3 flex flex-col gap-3">
                          {submission.content && !submission.answers && (
                            <EssayMarker
                              key={
                                submission.revised_at ?? submission.submitted_at
                              }
                              submissionId={submission.id}
                              content={submission.content}
                              marks={submission.essay_marks}
                              returned={submission.returned_at !== null}
                            />
                          )}
                          {submission.content && submission.answers && (
                            <p className="whitespace-pre-wrap break-words rounded-xl bg-background px-4 py-3">
                              {submission.content}
                            </p>
                          )}
                          <EssayVersions versions={submission.essay_versions} />
                          <FileLinks files={submission.files} links={links} />
                          {submission.answers && (
                            <details>
                              <summary className="cursor-pointer text-sm font-medium text-accent-dark">
                                Xem bài làm
                              </summary>
                              <div className="mt-3">
                                {assignment.sheet?.video ? (
                                  <VideoGapReview
                                    showVideo={false}
                                    sheet={assignment.sheet}
                                    answers={submission.answers}
                                    results={submission.results}
                                    answerKey={savedKey?.answers}
                                  />
                                ) : assignment.sheet ? (
                                  <WorksheetReview
                                    exercises={sheetExercises(
                                      assignment.sheet,
                                      assignment.skill,
                                    )}
                                    answers={submission.answers}
                                    results={submission.results}
                                    answerKey={savedKey?.answers}
                                  />
                                ) : (
                                  <AnswerReview
                                    questions={assignment.questions}
                                    answers={submission.answers}
                                    results={submission.results}
                                    answerKey={savedKey?.answers}
                                  />
                                )}
                              </div>
                            </details>
                          )}
                          {ai && <AiGradeResult grade={ai.result} />}
                          {useAi &&
                            (submission.files.length > 0 ||
                              submission.content) && (
                              <AiGradeButton
                                submissionIds={[submission.id]}
                                label={ai ? "AI chấm lại" : "AI chấm thử"}
                              />
                            )}
                          <div className="flex flex-col gap-4 md:flex-row md:items-start">
                            <WorkPhotos
                              files={submission.files}
                              links={links}
                            />
                            <div className="min-w-0 flex-1 md:sticky md:top-4">
                              <ActionForm
                                action={gradeSubmission}
                                openNext={!submission.graded_at}
                                buttonLabel={
                                  submission.graded_at ? "Sửa điểm" : "Lưu điểm"
                                }
                              >
                                <input
                                  type="hidden"
                                  name="submissionId"
                                  value={submission.id}
                                />
                                <GradeFields
                                  key={
                                    submission.graded_at ??
                                    ai?.created_at ??
                                    "new"
                                  }
                                  savedScore={draft?.score ?? submission.score}
                                  savedFeedback={
                                    draft?.feedback ?? submission.feedback
                                  }
                                />
                              </ActionForm>
                            </div>
                          </div>
                        </div>
                      </details>
                    ) : (
                      heading
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="mt-6">
              <ReviewDueForm
                kind="homework"
                id={assignment.id}
                dueAt={assignment.review_due_at}
              />
            </div>
          </>
        }
        task={
          <>
            <div className="flex flex-col gap-3">
              {assignment.instructions && (
                <p className="whitespace-pre-wrap break-words">
                  {assignment.instructions}
                </p>
              )}
              <FileLinks files={assignment.files} links={links} />
              <EditAssignment
                assignment={assignment}
                open={edit === "1"}
                skillLocked={
                  assignment.sheet !== null &&
                  (video !== undefined || assignment.submissions.length > 0)
                }
              />
              {(assignment.sheet || assignment.submissions.length === 0) && (
                <details className="rounded-2xl border border-accent-dark/20 px-4 py-3">
                  <summary className="cursor-pointer font-medium text-accent-dark">
                    {video
                      ? `Video và các từ đã đục (${assignment.questions.length} từ)`
                      : assignment.sheet
                        ? `Đề và đáp án trên web (${assignment.questions.length} câu)`
                        : "Cho học sinh làm bài trên web"}
                  </summary>
                  <div className="mt-4">
                    <ActionForm
                      action={saveWorksheet}
                      buttonLabel="Lưu"
                      confirmMessage={
                        assignment.submissions.length > 0
                          ? "Web sẽ chấm lại các bài đã nộp theo đáp án mới. Điểm và nhận xét bạn đã sửa tay sẽ bị thay. Tiếp tục?"
                          : undefined
                      }
                    >
                      <input
                        type="hidden"
                        name="assignmentId"
                        value={assignment.id}
                      />
                      {video ? (
                        <VideoGapField
                          answersOnly={assignment.submissions.length > 0}
                          initial={savedSheet}
                        />
                      ) : (
                        <WorksheetField
                          key={assignment.sheet ? "edit" : "new"}
                          answersOnly={assignment.submissions.length > 0}
                          initial={savedSheet}
                        />
                      )}
                    </ActionForm>
                  </div>
                </details>
              )}
              {!assignment.sheet && (
                <details className="rounded-2xl border border-accent-dark/20 px-4 py-3">
                  <summary className="cursor-pointer font-medium text-accent-dark">
                    {assignment.questions.length > 0
                      ? `Đáp án phiếu trả lời (${assignment.questions.length} câu)`
                      : "Thêm phiếu trả lời tự chấm"}
                  </summary>
                  <div className="mt-4">
                    <ActionForm
                      action={saveAnswerKey}
                      buttonLabel="Lưu đáp án"
                      confirmMessage={
                        assignment.submissions.some((item) => item.answers)
                          ? "Web sẽ chấm lại tất cả phiếu đã nộp theo đáp án mới. Điểm và nhận xét bạn đã sửa tay ở các bài đó sẽ bị thay. Tiếp tục?"
                          : undefined
                      }
                    >
                      <input
                        type="hidden"
                        name="assignmentId"
                        value={assignment.id}
                      />
                      <AnswerKeyField label="Đáp án" defaultValue={keyText} />
                    </ActionForm>
                  </div>
                </details>
              )}
              {useAi && (
                <details className="rounded-2xl border border-accent-dark/20 px-4 py-3">
                  <summary className="cursor-pointer font-medium text-accent-dark">
                    {assignment.assignment_ai_keys
                      ? "Đáp án cho AI chấm (đã có)"
                      : "Thêm đáp án cho AI chấm"}
                  </summary>
                  <div className="mt-4">
                    <ActionForm action={saveAiKey} buttonLabel="Lưu đáp án">
                      <input
                        type="hidden"
                        name="assignmentId"
                        value={assignment.id}
                      />
                      <AiKeyField
                        defaultValue={assignment.assignment_ai_keys?.content}
                      />
                    </ActionForm>
                  </div>
                </details>
              )}
              {assignment.questions.length > 0 && !video && (
                <details className="rounded-2xl border border-accent-dark/20 px-4 py-3">
                  <summary className="cursor-pointer font-medium text-accent-dark">
                    Lời giải chi tiết
                    {guide?.ready
                      ? " (học sinh nộp xong xem được)"
                      : solution && (
                          <span className="text-red-600"> (chờ bạn duyệt)</span>
                        )}
                  </summary>
                  <div className="mt-4 flex flex-col gap-4">
                    {solution && assignment.sheet && (
                      <details>
                        <summary className="cursor-pointer text-sm font-medium text-accent-dark">
                          Xem như học sinh
                        </summary>
                        <div className="mt-3 flex flex-col gap-6">
                          <WorksheetReview
                            exercises={sheetExercises(
                              assignment.sheet,
                              assignment.skill,
                            )}
                            scripts={splitScripts(guide?.script ?? "")}
                            answers={assignment.questions.map(
                              (_, index) => savedKey?.answers[index]?.[0] ?? "",
                            )}
                            results={null}
                            answerKey={savedKey?.answers}
                            solution={solution}
                          />
                        </div>
                      </details>
                    )}
                    <GuideField
                      key={assignment.questions.length}
                      assignmentId={assignment.id}
                      questions={assignment.questions}
                      answers={savedKey?.answers ?? []}
                      sheet={assignment.sheet}
                      skill={assignment.skill}
                      canUseAi={aiGradingEnabled()}
                      initial={guide}
                    />
                  </div>
                </details>
              )}
              <div className="mt-5 border-t border-accent-dark/20 pt-6">
                <WorkTools
                  kind="homework"
                  id={assignment.id}
                  classId={assignment.class_id}
                  title={assignment.title}
                  done={assignment.submissions.length}
                  listHref={`/teacher/homework?class=${assignment.class_id}&stage=${assignment.stage}`}
                />
              </div>
            </div>
          </>
        }
      />
    </PageShell>
  );
}
