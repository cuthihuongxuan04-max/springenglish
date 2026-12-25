import type { createClient } from "@/lib/supabase/server";
import {
  kinds,
  type Kind,
  type UnitResult,
  type UnitSummary,
  type UnitTopic,
} from "@/lib/units";

export type UnitExerciseRow = {
  id: string;
  unit: number | null;
  topic_id: string | null;
  kind: Kind;
  title: string;
  question_count: number;
  due_at: string;
  unit_results: UnitResult[];
};

export type UnitBank = { topics: UnitTopic[]; exercises: UnitExerciseRow[] };

// Kho bài dùng chung cho mọi lớp cùng khối của một giáo viên. Học sinh chỉ nhận
// được kết quả của chính mình.
export async function loadUnitBank(
  supabase: Awaited<ReturnType<typeof createClient>>,
  owner: { teacher_id: string; grade: number | null },
): Promise<UnitBank | null> {
  if (!owner.grade) return null;
  const [{ data: topics }, { data: exercises }] = await Promise.all([
    supabase
      .from("unit_topics")
      .select("id, name")
      .eq("teacher_id", owner.teacher_id)
      .eq("grade", owner.grade)
      .order("created_at")
      .overrideTypes<UnitTopic[], { merge: false }>(),
    supabase
      .from("unit_exercises")
      .select(
        "id, unit, topic_id, kind, title, question_count, due_at, unit_results(student_id, attempts, first_score, first_seconds, first_at, best_score)",
      )
      .eq("teacher_id", owner.teacher_id)
      .eq("grade", owner.grade)
      .order("created_at")
      .overrideTypes<UnitExerciseRow[], { merge: false }>(),
  ]);
  return topics && exercises ? { topics, exercises } : null;
}

// Điểm trung bình tính theo lần làm đầu tiên. Bài hết hạn trước khi học sinh vào
// lớp thì không tính là thiếu.
export function summarizeUnits(
  { topics, exercises }: UnitBank,
  studentId: string,
  joinedAt: string,
): UnitSummary {
  const summary: UnitSummary = {
    total: exercises.length,
    done: 0,
    average: null,
    seconds: 0,
    late: [],
    missing: [],
  };
  let points = 0;
  for (const exercise of exercises) {
    const place = exercise.unit
      ? `Unit ${exercise.unit}`
      : topics.find((topic) => topic.id === exercise.topic_id)?.name;
    const name = `${place}, ${kinds[exercise.kind].label}: ${exercise.title}`;
    const due = new Date(exercise.due_at);
    const result = exercise.unit_results.find(
      (item) => item.student_id === studentId,
    );
    if (result) {
      summary.done += 1;
      summary.seconds += result.first_seconds;
      points += Number(result.first_score);
      if (new Date(result.first_at) > due) summary.late.push(name);
    } else if (due.getTime() < Date.now() && due > new Date(joinedAt)) {
      summary.missing.push(name);
    }
  }
  if (summary.done > 0) summary.average = points / summary.done;
  return summary;
}
