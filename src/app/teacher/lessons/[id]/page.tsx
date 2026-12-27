import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import FeedbackNote from "@/components/feedback-note";
import Field, { inputClass } from "@/components/field";
import IpaTextarea from "@/components/ipa-textarea";
import LessonEditor from "@/components/lesson-editor";
import PageShell from "@/components/page-shell";
import WorkTabs from "@/components/work-tabs";
import WorkTools from "@/components/work-tools";
import QuestionCard from "@/components/question-card";
import QuestionEditor from "@/components/question-editor";
import ReviewDueForm from "@/components/review-due-form";
import { TakeVideo } from "@/components/take-video";
import { requireArea } from "@/lib/auth";
import { fromInputTime, toInputTime } from "@/lib/dates";
import { HOMEWORK_BUCKET } from "@/lib/homework";
import { emailNotes } from "@/lib/notify";
import {
  answerLabel,
  commentStatus,
  feedbackBySentence,
  isQuestionLesson,
  lessonType,
  NEEDS_REDO,
  nextRedoDue,
  picturePaths,
  ratingLabels,
  RECORDINGS_BUCKET,
  signPaths,
  waitingSpeakers,
  type Feedback,
  type LessonContent,
  type Recording,
  type SpeakingComment,
  type SpeakingNote,
} from "@/lib/speaking";
import { saveSpeakingComments } from "../actions";

type LessonDetail = LessonContent & {
  id: string;
  class_id: string;
  title: string;
  due_at: string;
  review_due_at: string | null;
  classes: { name: string };
  recordings: (Recording & { saved_at: string })[];
  speaking_comments: ({ student_id: string } & SpeakingComment)[];
  speaking_notes: ({ student_id: string } & SpeakingNote)[];
};
type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

// Một form cho mọi câu của một học sinh, để em chỉ nhận một email
function AnswerForm({
  lessonId,
  studentId,
  canSend,
  redoDue,
  waiting,
  children,
}: {
  lessonId: string;
  studentId: string;
  canSend: boolean;
  redoDue: string | null;
  waiting: boolean;
  children: ReactNode;
}) {
  if (!canSend) return children;
  return (
    <ActionForm
      action={saveSpeakingComments}
      buttonLabel="Gửi nhận xét"
      openNext={waiting}
    >
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="studentId" value={studentId} />
      <div className="group">
        {children}
        {/* Chỉ hiện khi có câu đang chọn Needs Improvement */}
        <div className="mt-6 hidden group-has-[[data-redo]:checked]:block">
          <Field label="Hạn quay lại video">
            <input
              type="datetime-local"
              name="redoDue"
              defaultValue={toInputTime(redoDue ?? defaultRedoDue())}
              className={inputClass}
            />
          </Field>
        </div>
      </div>
    </ActionForm>
  );
}

// Gợi ý sẵn 21:00 ba ngày sau, giáo viên đổi được
function defaultRedoDue() {
  const day = toInputTime(
    new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
  ).slice(0, 10);
  return fromInputTime(`${day}T21:00`).toISOString();
}

function AnswerFields({
  place,
  path,
  feedback,
}: {
  place: number;
  path: string;
  feedback?: Feedback;
}) {
  // Nhận xét cũ dành cho video cũ, video mới thì nhận xét lại từ đầu
  const current = feedback?.retaken ? undefined : feedback;
  return (
    <div className="mt-3 flex flex-col gap-3">
      {feedback?.retaken && (
        <div>
          <p className="text-sm font-medium text-accent-dark">
            Học sinh đã quay lại câu này.
          </p>
          <FeedbackNote title="Nhận xét lần trước" feedback={feedback} />
        </div>
      )}
      <input type="hidden" name="sentence" value={place} />
      <input type="hidden" name="path" value={path} />
      <IpaTextarea
        label="Nhận xét"
        name="comment"
        defaultValue={current?.comment ?? ""}
      />
      <Field label="Điểm">
        <select
          name="rating"
          defaultValue={current?.rating ?? ""}
          className={inputClass}
        >
          <option value="">Chưa chấm điểm</option>
          {Object.entries(ratingLabels).map(([value, text]) => (
            <option
              key={value}
              value={value}
              data-redo={value === NEEDS_REDO || undefined}
            >
              {text}
              {value === NEEDS_REDO && " (học sinh phải quay lại)"}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

export default async function TeacherLessonPage({
  params,
  searchParams,
}: PageProps<"/teacher/lessons/[id]">) {
  const { id } = await params;
  const { student: openStudent, email, edit } = await searchParams;
  const { supabase, role } = await requireArea("teacher");
  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "id, class_id, title, due_at, video_id, video_path, sentences, review_due_at, classes(name), recordings(student_id, sentence, path, saved_at), speaking_comments(student_id, sentence, comment, rating, redo_due_at, updated_at), speaking_notes(student_id, question, notes)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<LessonDetail, { merge: false }>();
  if (!lesson) {
    notFound();
  }

  const [{ data: members, error }, urls, pictures] = await Promise.all([
    supabase
      .from("class_members")
      .select("student_id, profiles(full_name, email)")
      .eq("class_id", lesson.class_id)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    signPaths(
      supabase,
      RECORDINGS_BUCKET,
      lesson.recordings.map((item) => item.path),
    ),
    signPaths(supabase, HOMEWORK_BUCKET, picturePaths(lesson)),
  ]);

  const waiting = new Set(waitingSpeakers(lesson));
  const spoken = new Set(lesson.recordings.map((item) => item.student_id));
  // Học sinh đã nói xếp trước
  const sortedMembers = members?.toSorted(
    (a, b) =>
      Number(spoken.has(b.student_id)) - Number(spoken.has(a.student_id)),
  );
  const hasRecordings = lesson.recordings.length > 0;

  return (
    <PageShell
      role={role}
      title={lesson.title}
      back={`/teacher/lessons?class=${lesson.class_id}&type=${lessonType(lesson)}`}
      subtitle={lesson.classes.name}
      dueAt={lesson.due_at}
    >
      {typeof email === "string" && Object.hasOwn(emailNotes, email) && (
        <p className="mb-4 text-sm text-accent-dark">
          Đã giao bài. {emailNotes[email as keyof typeof emailNotes]}
        </p>
      )}
      <WorkTabs
        reviewLabel="Bài nói và nhận xét"
        reviewNote={`${spoken.size}/${members?.length ?? 0} em đã nói`}
        openTask={edit === "1"}
        review={
          <>
            <p className="mb-3 text-sm text-foreground/70">
              Bấm vào tên học sinh để xem video và nhận xét từng câu.
            </p>
            {error && (
              <p className="text-sm text-red-600">
                Không tải được danh sách học sinh, vui lòng tải lại trang.
              </p>
            )}
            <ul className="flex flex-col gap-3">
              {sortedMembers?.map((member) => {
                const own = lesson.recordings.filter(
                  (item) => item.student_id === member.student_id,
                );
                const notes = lesson.speaking_notes.filter(
                  (item) => item.student_id === member.student_id,
                );
                // Các câu em đã quay video hoặc đã viết nháp
                const answered = [
                  ...new Set([
                    ...own.map((item) => item.sentence),
                    ...notes.map((item) => item.question),
                  ]),
                ]
                  .filter((place) => place < lesson.sentences.length)
                  .sort((a, b) => a - b)
                  .map((place) => ({
                    place,
                    recording: own.find((item) => item.sentence === place),
                    notes: notes.find((item) => item.question === place)?.notes,
                  }));
                const name =
                  member.profiles?.full_name ?? member.profiles?.email;
                const comments = lesson.speaking_comments.filter(
                  (item) => item.student_id === member.student_id,
                );
                const feedback = feedbackBySentence(comments, own);
                const late = own.some(
                  (item) => new Date(item.saved_at) > new Date(lesson.due_at),
                );
                const progress = `Đã nói ${own.length}/${lesson.sentences.length} câu${late ? ", có câu nộp muộn" : ""}`;
                return (
                  <li
                    key={member.student_id}
                    className="rounded-2xl border border-accent-dark/20 px-4 py-3"
                  >
                    {answered.length === 0 ? (
                      <>
                        <p className="break-words font-medium">{name}</p>
                        <p className="text-sm text-foreground/70">Chưa luyện</p>
                      </>
                    ) : (
                      <details
                        open={member.student_id === openStudent}
                        data-waiting={
                          waiting.has(member.student_id) || undefined
                        }
                        className="scroll-mt-24"
                      >
                        <summary className="cursor-pointer break-words font-medium">
                          {name}
                          <span className="block text-sm font-normal text-accent-dark">
                            {progress}
                            {own.length > 0 &&
                              (commentStatus(comments, own) ||
                                ", chưa nhận xét")}
                            {notes.length > 0 && ", có nháp ý tưởng"}
                          </span>
                        </summary>
                        <AnswerForm
                          lessonId={lesson.id}
                          studentId={member.student_id}
                          canSend={own.length > 0}
                          redoDue={nextRedoDue(feedback)}
                          waiting={waiting.has(member.student_id)}
                        >
                          <ol className="mt-3 flex flex-col gap-6">
                            {answered.map(({ place, recording, notes }) => (
                              <li key={recording?.path ?? place}>
                                <p className="mb-1 text-sm text-foreground/70">
                                  {answerLabel(lesson, place)}.
                                </p>
                                <div className="mb-2 text-sm">
                                  {isQuestionLesson(lesson) ? (
                                    <QuestionCard
                                      question={lesson.sentences[place]}
                                      pictureUrl={pictures.get(
                                        lesson.sentences[place].image ?? "",
                                      )}
                                    />
                                  ) : (
                                    <p lang="en" className="break-words">
                                      {lesson.sentences[place].text}
                                    </p>
                                  )}
                                </div>
                                {notes && (
                                  <div className="mb-2 rounded-xl bg-background px-3 py-2 text-sm">
                                    <p className="font-medium">
                                      Nháp của học sinh
                                    </p>
                                    <p className="whitespace-pre-line break-words">
                                      {notes}
                                    </p>
                                  </div>
                                )}
                                {recording ? (
                                  <>
                                    <TakeVideo
                                      src={urls.get(recording.path)}
                                      label={`${name}, câu ${place + 1}`}
                                    />
                                    <AnswerFields
                                      place={place}
                                      path={recording.path}
                                      feedback={feedback[place]}
                                    />
                                  </>
                                ) : (
                                  <p className="text-sm text-foreground/70">
                                    Chưa quay video câu này
                                  </p>
                                )}
                              </li>
                            ))}
                          </ol>
                        </AnswerForm>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="mt-6">
              <ReviewDueForm
                kind="lesson"
                id={lesson.id}
                dueAt={lesson.review_due_at}
              />
            </div>
          </>
        }
        task={
          <>
            {isQuestionLesson(lesson) ? (
              <QuestionEditor
                classId={lesson.class_id}
                lesson={{
                  id: lesson.id,
                  title: lesson.title,
                  dueAt: lesson.due_at,
                  questions: lesson.sentences,
                }}
                pictureUrls={Object.fromEntries(pictures)}
                hasRecordings={hasRecordings}
              />
            ) : (
              <LessonEditor
                classId={lesson.class_id}
                lesson={{
                  id: lesson.id,
                  title: lesson.title,
                  dueAt: lesson.due_at,
                  videoId: lesson.video_id,
                  videoPath: lesson.video_path,
                  sentences: lesson.sentences,
                }}
                hasRecordings={hasRecordings}
              />
            )}
            <div className="mt-8 border-t border-accent-dark/20 pt-6">
              <WorkTools
                kind="lesson"
                id={lesson.id}
                classId={lesson.class_id}
                title={lesson.title}
                done={spoken.size}
                listHref={`/teacher/lessons?class=${lesson.class_id}&type=${lessonType(lesson)}`}
              />
            </div>
          </>
        }
      />
    </PageShell>
  );
}
