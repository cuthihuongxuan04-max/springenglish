"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { fromInputTime } from "@/lib/dates";
import { isKind, parseExercise, parseUnit } from "@/lib/units";

export async function saveUnitExercise(input: {
  id: string | null;
  classId: string;
  unit: string | null;
  topicId: string | null;
  kind: string;
  title: string;
  text: string;
  key: string;
  explain: string;
  due: string;
}): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const title = String(input.title).trim();
  if (!isKind(input.kind)) return { error: "Dạng bài không đúng." };
  if (!title || title.length > 200) {
    return { error: "Tên bài cần có từ 1 đến 200 ký tự." };
  }
  const dueAt = fromInputTime(String(input.due));
  if (Number.isNaN(dueAt.getTime())) {
    return { error: "Bạn chưa chọn hạn nộp." };
  }
  if (!input.id && dueAt.getTime() < Date.now()) {
    return { error: "Hạn nộp phải sau thời điểm hiện tại." };
  }
  const parsed = parseExercise(
    input.kind,
    String(input.text),
    String(input.key),
    String(input.explain),
  );
  if (parsed.error) return { error: parsed.error };
  if (parsed.intro.length > 2000) {
    return { error: "Phần yêu cầu ở đầu bài dài quá 2000 ký tự." };
  }

  const { error } = await supabase.rpc("save_unit_exercise", {
    p_exercise_id: input.id,
    p_class_id: input.classId,
    p_unit: parseUnit(input.unit) ?? null,
    p_topic_id: input.topicId,
    p_kind: input.kind,
    p_title: title,
    p_intro: parsed.intro,
    p_questions: parsed.questions,
    p_key: parsed.key,
    p_due_at: dueAt.toISOString(),
  });
  if (error) return { error: "Chưa lưu được bài, vui lòng thử lại." };

  revalidatePath("/teacher/units");
  return { success: "Đã lưu bài." };
}

export async function setUnitDue(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const dueAt = fromInputTime(String(formData.get("due") ?? ""));
  if (Number.isNaN(dueAt.getTime())) {
    return { error: "Bạn chưa chọn hạn nộp." };
  }
  if (dueAt.getTime() < Date.now()) {
    return { error: "Hạn nộp phải sau thời điểm hiện tại." };
  }
  const { data, error } = await supabase.rpc("set_unit_due", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_unit: parseUnit(formData.get("unit")) ?? null,
    p_topic_id: String(formData.get("topicId") ?? "") || null,
    p_due_at: dueAt.toISOString(),
  });
  if (error) return { error: "Chưa đặt được hạn nộp, vui lòng thử lại." };
  revalidatePath("/teacher/units");
  return { success: `Đã đặt hạn nộp cho ${data} bài.` };
}

export async function deleteUnitExercise(id: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_unit_exercise", {
    p_exercise_id: id,
  });
  if (error) return { error: "Chưa xóa được bài, vui lòng thử lại." };
  revalidatePath("/teacher/units");
  return { success: "Đã xóa bài." };
}

export async function createUnitTopic(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 100) {
    return { error: "Tên chuyên đề cần có từ 1 đến 100 ký tự." };
  }
  const { error } = await supabase.rpc("create_unit_topic", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_name: name,
  });
  if (error) return { error: "Chưa thêm được chuyên đề, vui lòng thử lại." };
  revalidatePath("/teacher/units");
  return { success: `Đã thêm chuyên đề "${name}".` };
}

export async function deleteUnitTopic(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_unit_topic", {
    p_topic_id: String(formData.get("topicId") ?? ""),
  });
  if (error) {
    return {
      error: error.message.includes("TOPIC_NOT_EMPTY")
        ? "Chuyên đề vẫn còn bài. Bạn xóa hết bài bên trong trước nhé."
        : "Chưa xóa được chuyên đề, vui lòng thử lại.",
    };
  }
  revalidatePath("/teacher/units");
  return { success: "Đã xóa chuyên đề." };
}
