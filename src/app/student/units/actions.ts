"use server";

import { requireArea } from "@/lib/auth";
import type { UnitAnswer, UnitKey, UnitMarks } from "@/lib/units";

export async function startUnitExercise(
  exerciseId: string,
): Promise<{ error: string } | { seconds: number }> {
  const { supabase } = await requireArea("student");
  const { data, error } = await supabase.rpc("start_unit_exercise", {
    p_exercise_id: exerciseId,
  });
  if (error) return { error: "Chưa bắt đầu được, em thử lại nhé." };
  return { seconds: Number(data) };
}

export async function submitUnitExercise(
  exerciseId: string,
  answers: UnitAnswer[],
): Promise<{ error: string } | { marks: UnitMarks }> {
  const { supabase } = await requireArea("student");
  const { data, error } = await supabase.rpc("submit_unit_exercise", {
    p_exercise_id: exerciseId,
    p_answers: answers,
  });
  if (error) {
    return {
      error: error.message.includes("INVALID_ANSWERS")
        ? "Giáo viên vừa sửa bài này, em tải lại trang rồi làm lại nhé."
        : "Chưa nộp được bài, em thử lại nhé.",
    };
  }
  return { marks: data as UnitMarks };
}

export async function reviewUnitMistake(
  exerciseId: string,
  item: number,
  answer: UnitAnswer,
): Promise<{ error: string } | { right: boolean; key: UnitKey }> {
  const { supabase } = await requireArea("student");
  const { data, error } = await supabase.rpc("review_unit_mistake", {
    p_exercise_id: exerciseId,
    p_item: item,
    p_answer: answer,
  });
  if (error) {
    return {
      error: error.message.includes("MISTAKE_NOT_FOUND")
        ? "Câu này không còn trong danh sách, em tải lại trang nhé."
        : "Chưa kiểm tra được, em thử lại nhé.",
    };
  }
  return data as { right: boolean; key: UnitKey };
}
