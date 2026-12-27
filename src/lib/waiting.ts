import type { SupabaseClient } from "@supabase/supabase-js";
import { waitingSpeakers, type SpeakingComment } from "./speaking";

type HomeworkRow = {
  id: string;
  title: string;
  due_at: string;
  class_id: string;
  submissions: { student_id: string }[];
};
type LessonRow = {
  id: string;
  title: string;
  due_at: string;
  class_id: string;
  recordings: { student_id: string; sentence: number; saved_at: string }[];
  speaking_comments: ({ student_id: string } & SpeakingComment)[];
};

export type WaitingItem = {
  id: string;
  kind: "homework" | "lessons";
  title: string;
  dueAt: string;
  classId: string;
  // Số em đang chờ giáo viên chấm hoặc nhận xét
  count: number;
};

// Bài đang chờ chấm, bài giao lâu nhất lên trước. Không có classId là mọi lớp của giáo viên.
// Chỉ tính học sinh còn trong lớp, giống nút chuông. Trả về null nếu không tải được.
export async function loadWaiting(
  supabase: SupabaseClient,
  classId?: string,
): Promise<WaitingItem[] | null> {
  let members = supabase.from("class_members").select("class_id, student_id");
  let homework = supabase
    .from("assignments")
    .select("id, title, due_at, class_id, submissions!inner(student_id)")
    .is("submissions.graded_at", null)
    // Đã trả bài cho em sửa thì chưa phải chấm
    .is("submissions.returned_at", null);
  let lessons = supabase
    .from("lessons")
    .select(
      "id, title, due_at, class_id, recordings!inner(student_id, sentence, saved_at), speaking_comments(student_id, sentence, comment, rating, redo_due_at, updated_at)",
    );
  if (classId) {
    members = members.eq("class_id", classId);
    homework = homework.eq("class_id", classId);
    lessons = lessons.eq("class_id", classId);
  }
  const [memberRows, homeworkRows, lessonRows] = await Promise.all([
    members,
    homework.overrideTypes<HomeworkRow[], { merge: false }>(),
    lessons.overrideTypes<LessonRow[], { merge: false }>(),
  ]);
  if (!memberRows.data || !homeworkRows.data || !lessonRows.data) return null;

  const inClass = new Set(
    memberRows.data.map((row) => `${row.class_id} ${row.student_id}`),
  );
  const item = (
    kind: WaitingItem["kind"],
    row: HomeworkRow | LessonRow,
    students: string[],
  ): WaitingItem => ({
    id: row.id,
    kind,
    title: row.title,
    dueAt: row.due_at,
    classId: row.class_id,
    count: students.filter((id) => inClass.has(`${row.class_id} ${id}`)).length,
  });
  return [
    ...homeworkRows.data.map((row) =>
      item(
        "homework",
        row,
        row.submissions.map((submission) => submission.student_id),
      ),
    ),
    ...lessonRows.data.map((row) => item("lessons", row, waitingSpeakers(row))),
  ]
    .filter(({ count }) => count > 0)
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
}

export const countWaiting = (items: WaitingItem[]) =>
  items.reduce((total, { count }) => total + count, 0);
