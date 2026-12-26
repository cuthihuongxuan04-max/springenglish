import Link from "next/link";
import ChoiceButtons from "@/components/choice-buttons";
import DueDate from "@/components/due-date";
import ClassNav from "@/components/class-nav";
import PageShell from "@/components/page-shell";
import WorkCard from "@/components/work-card";
import WorkTools from "@/components/work-tools";
import { requireTeacherClass } from "@/lib/auth";
import {
  countLessonTypes,
  lessonType,
  lessonTypeLabels,
  feedbackBySentence,
  parseLessonType,
  type LessonContent,
  type SpeakingComment,
} from "@/lib/speaking";

type LessonRow = LessonContent & {
  id: string;
  title: string;
  due_at: string;
  classes: { class_members: { count: number }[] };
  recordings: { student_id: string; sentence: number; saved_at: string }[];
  speaking_comments: ({ student_id: string } & SpeakingComment)[];
};

const spokenCount = (lesson: LessonRow) =>
  new Set(lesson.recordings.map((item) => item.student_id)).size;

function progressText(lesson: LessonRow) {
  const spoken = new Set(lesson.recordings.map((item) => item.student_id));
  const total = lesson.classes.class_members[0]?.count ?? 0;
  if (spoken.size === 0) return `0/${total} học sinh đã nói`;
  // Chưa được nhận xét câu nào, hoặc vừa quay lại sau nhận xét
  const waiting = [...spoken].filter((id) => {
    const own = (item: { student_id: string }) => item.student_id === id;
    const feedback = Object.values(
      feedbackBySentence(
        lesson.speaking_comments.filter(own),
        lesson.recordings.filter(own),
      ),
    );
    return feedback.length === 0 || feedback.some((item) => item.retaken);
  }).length;
  return `${spoken.size}/${total} học sinh đã nói${
    waiting > 0 ? `, ${waiting} em chờ nhận xét` : ", đã nhận xét hết"
  }. Bấm để xem`;
}

export default async function TeacherLessonsPage({
  searchParams,
}: PageProps<"/teacher/lessons">) {
  const params = await searchParams;
  const type = parseLessonType(params.type);
  const { supabase, role, classRow } = await requireTeacherClass(
    params.class,
    "lessons",
  );
  const { data: lessons, error } = await supabase
    .from("lessons")
    .select(
      "id, title, due_at, video_id, video_path, sentences, classes(class_members(count)), recordings(student_id, sentence, saved_at), speaking_comments(student_id, sentence, comment, rating, redo_due_at, updated_at)",
    )
    .eq("class_id", classRow.id)
    .order("created_at", { ascending: false })
    .overrideTypes<LessonRow[], { merge: false }>();

  const items = (lessons ?? []).filter((lesson) => lessonType(lesson) === type);

  return (
    <PageShell
      role={role}
      title={classRow.name}
      back={
        type
          ? `/teacher/lessons?class=${classRow.id}`
          : `/teacher/classes/${classRow.id}`
      }
    >
      <ClassNav
        role={role}
        classId={classRow.id}
        grade={classRow.grade}
        current="/teacher/lessons"
      />
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/teacher/lessons/new?class=${classRow.id}`}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
        >
          Thêm bài Shadowing
        </Link>
        <Link
          href={`/teacher/lessons/new?class=${classRow.id}&type=questions`}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
        >
          Thêm bài Speaking IELTS
        </Link>
      </div>
      <div className="mt-6 flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách bài luyện nói, vui lòng tải lại trang.
          </p>
        )}
        {lessons?.length === 0 && (
          <p className="text-sm text-foreground/70">
            Chưa có bài luyện nói nào.
          </p>
        )}
        {lessons && lessons.length > 0 && (
          <ChoiceButtons
            options={lessonTypeLabels}
            param="type"
            path="/teacher/lessons"
            classId={classRow.id}
            selected={type}
            counts={countLessonTypes(lessons)}
          />
        )}
        {type && items.length === 0 && !error && (
          <p className="text-sm text-foreground/70">Phần này chưa có bài.</p>
        )}
        {items.map((lesson) => (
          <WorkCard
            key={lesson.id}
            href={`/teacher/lessons/${lesson.id}`}
            tools={
              <WorkTools
                kind="lesson"
                id={lesson.id}
                title={lesson.title}
                done={spokenCount(lesson)}
                editHref={`/teacher/lessons/${lesson.id}?edit=1`}
              />
            }
          >
            <span className="block break-words font-medium">
              {lesson.title}
            </span>
            <span className="block text-sm text-foreground/70">
              {lesson.sentences.length} câu
            </span>
            <DueDate dueAt={lesson.due_at} />
            <span className="text-sm text-accent-dark">
              {progressText(lesson)}
            </span>
          </WorkCard>
        ))}
      </div>
    </PageShell>
  );
}
