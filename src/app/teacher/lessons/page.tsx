import Link from "next/link";
import FilterLinks from "@/components/filter-links";
import FoldedList from "@/components/folded-list";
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
  parseLessonType,
  waitingSpeakers,
  type LessonContent,
  type SpeakingComment,
} from "@/lib/speaking";

type LessonRow = LessonContent & {
  id: string;
  title: string;
  due_at: string;
  classes: { class_members: { student_id: string }[] };
  recordings: { student_id: string; sentence: number; saved_at: string }[];
  speaking_comments: ({ student_id: string } & SpeakingComment)[];
};

const newLessons = [
  { label: "Shadowing", note: "Nghe video rồi nói theo từng câu", type: "" },
  {
    label: "Speaking IELTS",
    note: "Trả lời câu hỏi, có gợi ý",
    type: "&type=questions",
  },
];

const spokenCount = (lesson: LessonRow) =>
  new Set(lesson.recordings.map((item) => item.student_id)).size;

function progressText(lesson: LessonRow) {
  const spoken = new Set(lesson.recordings.map((item) => item.student_id));
  const members = lesson.classes.class_members.map((item) => item.student_id);
  const total = members.length;
  if (spoken.size === 0) return `0/${total} học sinh đã nói`;
  const waiting = waitingSpeakers(lesson).filter((id) =>
    members.includes(id),
  ).length;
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
      "id, title, due_at, video_id, video_path, sentences, classes(class_members(student_id)), recordings(student_id, sentence, saved_at), speaking_comments(student_id, sentence, comment, rating, redo_due_at, updated_at)",
    )
    .eq("class_id", classRow.id)
    .order("created_at", { ascending: false })
    .overrideTypes<LessonRow[], { merge: false }>();

  const items = (lessons ?? []).filter(
    (lesson) => !type || lessonType(lesson) === type,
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
        current="/teacher/lessons"
      />
      <details className="text-sm">
        <summary className="inline-block cursor-pointer list-none rounded-full bg-accent-dark px-5 py-3 font-medium text-white [&::-webkit-details-marker]:hidden">
          Thêm bài
        </summary>
        <ul className="mt-2 flex max-w-md flex-col divide-y divide-accent-dark/10 rounded-2xl border border-accent-dark/20">
          {newLessons.map(({ label, note, type }) => (
            <li key={label}>
              <Link
                href={`/teacher/lessons/new?class=${classRow.id}${type}`}
                className="block rounded-2xl px-4 py-3 hover:bg-accent-dark/5"
              >
                <span className="block font-medium text-accent-dark">
                  {label}
                </span>
                <span className="block text-foreground/70">{note}</span>
              </Link>
            </li>
          ))}
        </ul>
      </details>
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
          <FilterLinks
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
        <FoldedList>
          {items.map((lesson) => (
            <WorkCard
              key={lesson.id}
              href={`/teacher/lessons/${lesson.id}`}
              tools={
                <WorkTools
                  kind="lesson"
                  id={lesson.id}
                  classId={classRow.id}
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
                {lessonTypeLabels[lessonType(lesson)]},{" "}
                {lesson.sentences.length} câu
              </span>
              <DueDate dueAt={lesson.due_at} />
              <span className="text-sm text-accent-dark">
                {progressText(lesson)}
              </span>
            </WorkCard>
          ))}
        </FoldedList>
      </div>
    </PageShell>
  );
}
