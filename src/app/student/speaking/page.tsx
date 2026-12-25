import Link from "next/link";
import ChoiceButtons from "@/components/choice-buttons";
import DueDate from "@/components/due-date";
import PageShell from "@/components/page-shell";
import { requireStudentClass, studentClassPath } from "@/lib/auth";
import {
  commentStatus,
  countLessonTypes,
  countRedo,
  feedbackBySentence,
  nextRedoDue,
  lessonType,
  lessonTypeLabels,
  parseLessonType,
  speakingStatus,
  type LessonContent,
  type SpeakingComment,
} from "@/lib/speaking";

type LessonRow = LessonContent & {
  id: string;
  title: string;
  due_at: string;
  recordings: { sentence: number; saved_at: string }[];
  speaking_comments: SpeakingComment[];
};

function RedoDue({ lesson }: { lesson: LessonRow }) {
  const dueAt = nextRedoDue(
    feedbackBySentence(lesson.speaking_comments, lesson.recordings),
  );
  return dueAt && <DueDate label="Hạn quay lại" dueAt={dueAt} />;
}

export default async function StudentSpeakingPage({
  searchParams,
}: PageProps<"/student/speaking">) {
  const params = await searchParams;
  const type = parseLessonType(params.type);
  const { supabase, studentClass } = await requireStudentClass(
    params.class,
    "lessons",
  );
  const { data: lessons, error } = await supabase
    .from("lessons")
    .select(
      "id, title, due_at, video_id, video_path, sentences, recordings(sentence, saved_at), speaking_comments(sentence, comment, rating, redo_due_at, updated_at)",
    )
    .eq("class_id", studentClass.id)
    .order("created_at", { ascending: false })
    .overrideTypes<LessonRow[], { merge: false }>();

  const items = (lessons ?? []).filter((lesson) => lessonType(lesson) === type);

  return (
    <PageShell
      role="student"
      title="Luyện nói"
      back={
        type
          ? `/student/speaking?class=${studentClass.id}`
          : studentClassPath(studentClass)
      }
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      <div className="flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách bài, em tải lại trang nhé.
          </p>
        )}
        {lessons?.length === 0 && (
          <p className="text-sm text-foreground/70">
            Lớp chưa có bài luyện nói nào.
          </p>
        )}
        {lessons && lessons.length > 0 && (
          <ChoiceButtons
            options={lessonTypeLabels}
            param="type"
            path="/student/speaking"
            classId={studentClass.id}
            selected={type}
            counts={countLessonTypes(lessons)}
          />
        )}
        {type && items.length === 0 && !error && (
          <p className="text-sm text-foreground/70">Phần này chưa có bài.</p>
        )}
        {items.map((lesson) => (
          <Link
            key={lesson.id}
            href={`/student/speaking/${lesson.id}`}
            className="rounded-2xl border border-accent-dark/20 px-4 py-3 hover:bg-accent-dark/5"
          >
            <span className="block break-words font-medium">
              {lesson.title}
            </span>
            <DueDate dueAt={lesson.due_at} />
            <span
              className={`text-sm ${countRedo(lesson.speaking_comments, lesson.recordings) > 0 ? "font-medium text-red-600" : "text-accent-dark"}`}
            >
              {speakingStatus(
                lesson.due_at,
                lesson.recordings.length,
                lesson.sentences.length,
              )}
              {commentStatus(lesson.speaking_comments, lesson.recordings)}
            </span>
            <RedoDue lesson={lesson} />
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
