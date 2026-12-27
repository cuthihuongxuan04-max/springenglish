import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ActionForm from "@/components/action-form";
import { AnswerReview, AnswerSheet } from "@/components/answer-sheet";
import AudioPlayer from "@/components/audio-player";
import Field, { inputClass } from "@/components/field";
import FileLinks from "@/components/file-links";
import PageShell from "@/components/page-shell";
import PassageSplit from "@/components/passage-split";
import ReadingTools from "@/components/reading-tools";
import ScriptPracticeForm from "@/components/script-practice";
import ScriptPracticeReview from "@/components/script-practice-review";
import ScriptView from "@/components/script-view";
import SolutionProgress from "@/components/solution-progress";
import WorksheetForm from "@/components/worksheet-form";
import WorksheetReview from "@/components/worksheet-review";
import type { Question } from "@/lib/answer-key";
import { requireArea, studentClassPath } from "@/lib/auth";
import {
  hasContent,
  PASS_PERCENT,
  percentRight,
  questionLabels,
  splitScripts,
  type Guide,
  type ScriptPractice,
} from "@/lib/guide";
import {
  formatDateTime,
  isUnfinished,
  isAudio,
  linkFiles,
  skillLabels,
  stageLabels,
  submissionStatus,
  type StoredFile,
  type Submission,
} from "@/lib/homework";
import {
  exercisesOf,
  splitPassages,
  type Exercise,
  type Sheet,
} from "@/lib/worksheet";
import { VideoGapForm, VideoGapReview } from "@/components/video-gaps";
import { reviseEssay, submitHomework } from "../actions";
import EssayInput from "@/components/essay-input";
import EssayReview, { EssayVersions } from "@/components/essay-review";

type AssignmentDetail = {
  id: string;
  class_id: string;
  title: string;
  instructions: string;
  skill: string;
  stage: string;
  due_at: string;
  files: StoredFile[];
  questions: Question[];
  sheet: Sheet | null;
  classes: { name: string; grade: number | null };
  submissions: Submission[];
};

const isOnWeb = <T extends Exercise>(
  exercise: T,
): exercise is T & { sheet: Sheet } => exercise.sheet !== null;

export default async function StudentAssignmentPage({
  params,
}: PageProps<"/student/homework/[id]">) {
  const { id } = await params;
  const { supabase, userId } = await requireArea("student");

  const { data: assignment } = await supabase
    .from("assignments")
    .select(
      "id, class_id, title, instructions, skill, stage, due_at, files, classes(name, grade), questions, sheet, submissions(id, student_id, content, files, submitted_at, score, feedback, graded_at, answers, results, homework_state, essay_marks, returned_at, revised_at, essay_versions(number, content, marks, score, feedback))",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<AssignmentDetail, { merge: false }>();

  if (!assignment) {
    notFound();
  }
  const studentClass = {
    id: assignment.class_id,
    grade: assignment.classes.grade,
  };
  if (studentClass.grade) {
    redirect(studentClassPath(studentClass));
  }

  const submission: Submission | undefined = assignment.submissions[0];
  const { sheet } = assignment;
  const hasSheet = assignment.questions.length > 0;
  const autoGraded = assignment.questions.some((question) => !question.open);
  const [
    links,
    { data: savedKey },
    { data: guide },
    { data: practice },
    { data: practiceScript },
  ] = await Promise.all([
    linkFiles(supabase, [...assignment.files, ...(submission?.files ?? [])]),
    // Database chỉ trả về đáp án khi em đã nộp và bài đã hết hạn
    supabase
      .from("assignment_keys")
      .select("answers")
      .eq("assignment_id", id)
      .maybeSingle()
      .overrideTypes<{ answers: string[][] }, { merge: false }>(),
    // Lời giải cũng vậy: có khi em đã nộp, và đã điền lại script nếu bài nghe dưới 70%
    supabase
      .from("assignment_guides")
      .select("script, items")
      .eq("assignment_id", id)
      .maybeSingle()
      .overrideTypes<Pick<Guide, "script" | "items">, { merge: false }>(),
    supabase
      .from("script_practices")
      .select("script, answers, results")
      .eq("assignment_id", id)
      .eq("student_id", userId)
      .maybeSingle()
      .overrideTypes<ScriptPractice, { merge: false }>(),
    supabase.rpc("get_script_practice", { p_assignment_id: id }),
  ]);

  const audio = assignment.files.filter(
    (file) => isAudio(file) && links.get(file.path)?.url,
  );
  // Audio của bài nào đặt ngay trên bài đó, audio chung nằm trên đầu trang
  const exercises = exercisesOf(assignment).map((exercise) => {
    const file = audio.find(({ path }) => path === exercise.audio);
    return {
      ...exercise,
      track: file && { name: file.name, url: links.get(file.path)!.url! },
    };
  });
  const listening = exercises.filter(({ kind }) => kind === "listening");
  const tracks = audio.filter(
    ({ path }) => !exercises.some((exercise) => exercise.audio === path),
  );
  // Tra từ và tô màu cho bài đọc, bài nghe
  const hasTools =
    !sheet?.video &&
    (["reading", "listening", "mixed"].includes(assignment.skill) ||
      (sheet !== null &&
        splitPassages(sheet).some(({ passage }) => passage.length > 0)));
  const withTools = (content: ReactNode) => (
    // Chừa chỗ cho thanh audio dính trên đầu trang
    <div
      style={
        {
          "--audio-height": tracks.length > 0 ? "7rem" : "0px",
        } as CSSProperties
      }
    >
      {hasTools ? (
        <ReadingTools
          storageKey={`marks:${userId}:${assignment.id}`}
          assignmentId={assignment.id}
        >
          {content}
        </ReadingTools>
      ) : (
        content
      )}
    </div>
  );

  const lockedScript = String(practiceScript ?? "");
  const solution =
    guide && guide.items.length > 0
      ? {
          items: guide.items,
          labels: questionLabels(assignment.questions, exercises),
        }
      : undefined;
  // Đang phải điền lại script thì chưa tô màu, tra từ ở bài đã nộp
  const review = submission?.answers && (
    <div className="mb-4">
      {sheet?.video ? (
        <VideoGapReview
          sheet={sheet}
          answers={submission.answers}
          results={submission.results}
          answerKey={savedKey?.answers}
        />
      ) : sheet ? (
        <WorksheetReview
          split
          // Đang điền lại script thì audio đã nằm ở phần script
          exercises={exercises
            .filter(isOnWeb)
            .map((item) =>
              lockedScript ? { ...item, track: undefined } : item,
            )}
          scripts={splitScripts(guide?.script ?? "")}
          answers={submission.answers}
          results={submission.results}
          answerKey={savedKey?.answers}
          solution={solution}
        />
      ) : (
        <AnswerReview
          questions={assignment.questions}
          answers={submission.answers}
          results={submission.results}
          answerKey={savedKey?.answers}
          solution={solution}
        />
      )}
      {!savedKey && !lockedScript && (
        <p className="mt-3 text-sm text-foreground/70">
          Đáp án đúng sẽ hiện sau khi hết hạn nộp.
        </p>
      )}
    </div>
  );
  const withProgress = (page: ReactNode) =>
    practice && isUnfinished(submission) ? (
      <SolutionProgress
        assignmentId={id}
        total={solution?.items.filter(hasContent).length ?? 0}
        storageKey={`solution-seen:${userId}:${id}`}
      >
        {page}
      </SolutionProgress>
    ) : (
      page
    );
  // Những bài nghe em phải điền lại script
  const weak = splitScripts(lockedScript).flatMap((script, part) => {
    const exercise = listening[part];
    if (!script.trim() || !exercise) return [];
    const { title, first, count } = exercise;
    return [
      {
        title,
        ...percentRight(
          submission?.results?.slice(first, first + count) ?? null,
        ),
      },
    ];
  });

  return (
    <PageShell
      role="student"
      title={assignment.title}
      back={`/student/homework?class=${assignment.class_id}&stage=${assignment.stage}`}
      subtitle={`${assignment.classes.name}, ${stageLabels[assignment.stage]}, ${skillLabels[assignment.skill]}`}
      dueAt={assignment.due_at}
      studentClass={studentClass}
    >
      <div className="flex flex-col gap-3">
        {assignment.instructions && (
          <p className="whitespace-pre-wrap break-words">
            {assignment.instructions}
          </p>
        )}
        <FileLinks
          files={assignment.files.filter((file) => !audio.includes(file))}
          links={links}
        />
      </div>
      {tracks.length > 0 && (
        <AudioPlayer
          tracks={tracks.map(({ path, name }) => ({
            name,
            url: links.get(path)!.url!,
          }))}
        />
      )}

      <h2 className="mb-1 mt-8 font-medium">Bài làm của em</h2>
      <p className="mb-4 text-sm text-accent-dark">
        {submissionStatus(assignment.due_at, submission)}
        {submission && `, lúc ${formatDateTime(submission.submitted_at)}`}
      </p>

      {submission?.feedback && (
        <div className="mb-4 rounded-xl bg-background px-4 py-3">
          <p className="text-sm font-medium">Nhận xét</p>
          <p className="whitespace-pre-wrap break-words">
            {submission.feedback}
          </p>
        </div>
      )}

      {submission && submission.files.length > 0 && (
        <div className="mb-4">
          <p className="mb-1 text-sm font-medium">File đã nộp</p>
          <FileLinks files={submission.files} links={links} />
        </div>
      )}

      {submission?.returned_at ? (
        <>
          <EssayReview
            content={submission.content}
            marks={submission.essay_marks}
          />
          <h3 className="mb-1 mt-6 font-medium">Bản sửa của em</h3>
          <p className="mb-3 text-sm text-foreground/70">
            Em sửa thẳng vào bài dưới đây rồi nộp lại.
          </p>
          <ActionForm
            key={submission.returned_at}
            action={reviseEssay}
            buttonLabel="Nộp bản sửa"
            draftKey={`revise:${userId}:${assignment.id}:${submission.returned_at}`}
          >
            <input type="hidden" name="assignmentId" value={assignment.id} />
            <Field label="Bài viết">
              <EssayInput defaultValue={submission.content} />
            </Field>
          </ActionForm>
        </>
      ) : submission?.graded_at || submission?.revised_at ? (
        <>
          {lockedScript ? (
            <>
              <div className="mb-4 rounded-xl bg-background px-4 py-3">
                {weak.map(({ title, right, total, percent }) => (
                  <p key={title} className="font-medium text-red-600">
                    {title ? `${title}: em` : "Em"} đúng {right}/{total} câu (
                    {percent}%).
                  </p>
                ))}
                <p>
                  Dưới {PASS_PERCENT}% nên em nghe lại và điền từ còn thiếu vào
                  script, rồi xem hết lời giải từng câu. Làm xong cả hai thì bài
                  mới được tính là hoàn thành.
                </p>
              </div>
              <div
                style={
                  {
                    "--audio-height": tracks.length > 0 ? "7rem" : "0px",
                  } as CSSProperties
                }
              >
                <ScriptPracticeForm
                  script={lockedScript}
                  listening={listening}
                  assignmentId={assignment.id}
                  draftKey={`script:${userId}:${assignment.id}`}
                  marksKey={`script-marks:${userId}:${assignment.id}`}
                />
              </div>
              <details className="my-4">
                <summary className="cursor-pointer font-medium text-accent-dark">
                  Xem lại bài đã nộp
                </summary>
                <div className="mt-3">{review}</div>
              </details>
            </>
          ) : (
            <>
              {practice && (
                <details className="mb-4">
                  <summary className="cursor-pointer font-medium text-accent-dark">
                    Bài điền script: đúng{" "}
                    {practice.results.filter(Boolean).length}/
                    {practice.results.length} chỗ
                  </summary>
                  <div className="mt-3">
                    <ScriptPracticeReview
                      practice={practice}
                      titles={listening.map(({ title }) => title)}
                    />
                  </div>
                </details>
              )}
              {practice && !isUnfinished(submission) && (
                <p className="mb-4 font-medium text-accent-dark">
                  Em đã hoàn thành bài này.
                </p>
              )}
              {review &&
                withProgress(
                  withTools(
                    guide?.script && !sheet ? (
                      <PassageSplit
                        label="Script"
                        passage={
                          <ScriptView
                            script={guide.script}
                            solution={solution}
                          />
                        }
                      >
                        {review}
                      </PassageSplit>
                    ) : (
                      review
                    ),
                  ),
                )}
            </>
          )}
          {submission.content &&
            (submission.essay_marks.length > 0 ? (
              <EssayReview
                content={submission.content}
                marks={submission.essay_marks}
              />
            ) : (
              <p className="whitespace-pre-wrap break-words">
                {submission.content}
              </p>
            ))}
        </>
      ) : (
        <ActionForm
          key={submission?.submitted_at ?? "new"}
          action={submitHomework}
          buttonLabel={submission ? "Nộp lại" : "Nộp bài"}
          upload={
            sheet
              ? undefined
              : {
                  label: submission?.files.length
                    ? "Chọn file khác để thay file đã nộp"
                    : hasSheet
                      ? "Gửi kèm file hoặc ảnh, không bắt buộc (tối đa 10 file)"
                      : "File Word, PDF hoặc ảnh chụp vở (tối đa 10 file)",
                  folder: `submission/${userId}`,
                }
          }
          replaces={submission?.files}
          // Bài làm ngay trên đề đã tự giữ bài dở
          draftKey={
            sheet
              ? undefined
              : `answers:${userId}:${assignment.id}:${submission?.submitted_at ?? "new"}`
          }
          confirmMessage={
            autoGraded
              ? "Nộp xong web chấm ngay và em không sửa được nữa. Em đã kiểm tra kỹ và muốn nộp bài?"
              : undefined
          }
        >
          <input type="hidden" name="assignmentId" value={assignment.id} />
          <input type="hidden" name="classId" value={assignment.class_id} />
          {sheet?.video ? (
            <VideoGapForm
              sheet={sheet}
              questions={assignment.questions}
              answers={submission?.answers}
              draftKey={`worksheet:${userId}:${assignment.id}`}
            />
          ) : sheet ? (
            withTools(
              <WorksheetForm
                exercises={exercises.filter(isOnWeb)}
                questions={assignment.questions}
                answers={submission?.answers}
                draftKey={`worksheet:${userId}:${assignment.id}`}
              />,
            )
          ) : (
            <>
              {hasSheet && (
                <AnswerSheet
                  questions={assignment.questions}
                  answers={submission?.answers}
                />
              )}
              <Field
                label={
                  hasSheet
                    ? "Ghi thêm, không bắt buộc"
                    : "Viết bài làm (nếu không nộp file)"
                }
              >
                {assignment.skill === "writing" && !hasSheet ? (
                  <EssayInput defaultValue={submission?.content} />
                ) : (
                  <textarea
                    name="content"
                    rows={hasSheet ? 2 : 5}
                    maxLength={10000}
                    defaultValue={submission?.content}
                    className={inputClass}
                  />
                )}
              </Field>
            </>
          )}
        </ActionForm>
      )}

      {submission && submission.essay_versions.length > 0 && (
        <div className="mt-6 flex flex-col gap-2">
          <EssayVersions versions={submission.essay_versions} />
        </div>
      )}

      <Link
        href={`/student/homework?class=${assignment.class_id}&stage=${assignment.stage}`}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về danh sách bài tập
      </Link>
    </PageShell>
  );
}
