"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import type { VocabWord } from "@/lib/vocab";

// Database kiểm tra lại quyền và từng từ
export async function saveVocabSet(input: {
  id: string | null;
  classId: string;
  title: string;
  words: VocabWord[];
}): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const title = input.title.trim();
  if (!title || title.length > 200) {
    return { error: "Tên bộ từ cần có từ 1 đến 200 ký tự." };
  }
  const { error } = await supabase.rpc("save_vocab_set", {
    p_id: input.id,
    p_class_id: input.classId,
    p_title: title,
    p_words: input.words,
  });
  if (error) return { error: "Không lưu được bộ từ, vui lòng thử lại." };
  revalidatePath("/teacher/vocabulary");
  return { success: input.id ? "Đã lưu." : "Đã giao bộ từ cho lớp." };
}

export async function deleteVocabSet(id: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_vocab_set", { p_id: id });
  if (error) return { error: "Không xóa được, vui lòng thử lại." };
  revalidatePath("/teacher/vocabulary");
  return {};
}
