import Link from "next/link";
import FilterLinks from "@/components/filter-links";
import FoldedList from "@/components/folded-list";
import DueDate from "@/components/due-date";
import PageShell from "@/components/page-shell";
import { requireStudentClass, studentClassPath } from "@/lib/auth";
import {
  commentStatus,
  countLessonTypes,
  feedbackBySentence,
  nextRedoDue,
  lessonType,
  lessonTypeLabels,
  parseLessonType,
  speakingStatus,
} from "@/lib/speaking";
import {
  sortByLeft,
  speakingLeft,
  statusColor,
  type SpeakingRow,
} from "@/lib/todo";

function RedoDue({ lesson }: { lesson: SpeakingRow }) {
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
    .overrideTypes<SpeakingRow[], { merge: false }>();

  const items = sortByLeft(
    (lessons ?? []).filter((lesson) => !type || lessonType(lesson) === type),
    speakingLeft,
  );

  return (
    <PageShell
      role="student"
      title="Luyện nói"
      back={studentClassPath(studentClass)}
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
          <FilterLinks
            options={lessonTypeLabels}
            param="type"
            path="/student/speaking"
            classId={studentClass.id}
            selected={type}
            counts={countLessonTypes(lessons)}
            left={countLessonTypes(lessons.filter(speakingLeft))}
          />
        )}
        {type && items.length === 0 && !error && (
          <p className="text-sm text-foreground/70">Phần này chưa có bài.</p>
        )}
        <FoldedList>
          {items.map((lesson) => (
            <Link
              key={lesson.id}
              href={`/student/speaking/${lesson.id}`}
              className="rounded-2xl border border-accent-dark/20 px-4 py-3 hover:bg-accent-dark/5"
            >
              <span className="block break-words font-medium">
                {lesson.title}
              </span>
              <span className="block text-sm text-foreground/70">
                {lessonTypeLabels[lessonType(lesson)]}
              </span>
              <DueDate dueAt={lesson.due_at} />
              <span
                className={`text-sm ${statusColor(
                  speakingLeft(lesson),
                  lesson.recordings.length >= lesson.sentences.length ||
                    new Date(lesson.due_at) < new Date(),
                )}`}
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
        </FoldedList>
      </div>
    </PageShell>
  );
}
