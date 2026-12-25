import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import DueDate from "@/components/due-date";
import {
  commentStatus,
  speakingStatus,
  type LessonContent,
  type SpeakingComment,
} from "@/lib/speaking";

type Row = LessonContent & {
  id: string;
  title: string;
  due_at: string;
  recordings: { student_id: string; sentence: number; saved_at: string }[];
  speaking_comments: ({ student_id: string } & SpeakingComment)[];
};

// Các bài luyện nói của một học sinh trong một lớp
export default async function SpeakingSummary({
  supabase,
  classId,
  studentId,
  viewer,
}: {
  supabase: SupabaseClient;
  classId: string;
  studentId: string;
  viewer: "teacher" | "student";
}) {
  const { data: lessons, error } = await supabase
    .from("lessons")
    .select(
      "id, title, due_at, video_id, video_path, sentences, recordings(student_id, sentence, saved_at), speaking_comments(student_id, sentence, comment, rating, redo_due_at, updated_at)"
    )
    .eq("class_id", classId)
    .order("created_at", { ascending: false })
    .overrideTypes<Row[], { merge: false }>();
  const own = (item: { student_id: string }) => item.student_id === studentId;

  return (
    <section className="mt-8">
      <h2 className="mb-2 font-medium">Luyện nói</h2>
      {error && (
        <p className="text-sm text-red-600">
          Không tải được phần luyện nói, hãy tải lại trang.
        </p>
      )}
      {lessons?.length === 0 && (
        <p className="text-sm text-foreground/70">Chưa có bài luyện nói nào.</p>
      )}
      <ul className="flex flex-col divide-y divide-accent-dark/10 text-sm">
        {lessons?.map((lesson) => {
          const done = lesson.recordings.filter(own).length;
          return (
            <li key={lesson.id}>
              <Link
                href={
                  viewer === "teacher"
                    ? `/teacher/lessons/${lesson.id}?student=${studentId}`
                    : `/student/speaking/${lesson.id}`
                }
                className="flex flex-wrap justify-between gap-x-4 py-3"
              >
                <span className="min-w-0 break-words font-medium">
                  {lesson.title}
                  <DueDate dueAt={lesson.due_at} />
                </span>
                <span className="text-accent-dark">
                  {speakingStatus(
                    lesson.due_at,
                    done,
                    lesson.sentences.length
                  )}
                  {commentStatus(
                    lesson.speaking_comments.filter(own),
                    lesson.recordings.filter(own)
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
