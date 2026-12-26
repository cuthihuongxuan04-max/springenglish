"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { MAX_EXAMPLE, type VocabWord } from "@/lib/vocab";

export async function removeWord(word: string): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("remove_word", { p_word: word });
  if (error) return { error: "Không bỏ được, em thử lại nhé." };
  revalidatePath("/student/vocabulary", "layout");
  return {};
}

// Database kiểm tra lại từng từ
export async function saveWordSet(input: {
  id: string | null;
  title: string;
  words: VocabWord[];
}): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requireArea("student");
  const title = input.title.trim();
  if (!title || title.length > 200) {
    return { error: "Tên bộ từ cần có từ 1 đến 200 ký tự." };
  }
  // Database không kiểm tra ví dụ
  if (
    input.words.some(
      ({ example }) =>
        example !== undefined &&
        (typeof example !== "string" || example.length > MAX_EXAMPLE),
    )
  ) {
    return { error: "Có câu ví dụ dài quá, em viết ngắn lại nhé." };
  }
  const { data, error } = await supabase.rpc("save_word_set", {
    p_id: input.id,
    p_title: title,
    p_words: input.words,
  });
  if (error) return { error: "Không lưu được bộ từ, em thử lại nhé." };
  revalidatePath("/student/vocabulary", "layout");
  return { id: String(data) };
}

export async function deleteWordSet(id: string): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("delete_word_set", { p_id: id });
  if (error) return { error: "Không xóa được, em thử lại nhé." };
  // Không làm mới trang đang mở vì bộ này không còn nữa
  revalidatePath("/student/vocabulary");
  return {};
}
