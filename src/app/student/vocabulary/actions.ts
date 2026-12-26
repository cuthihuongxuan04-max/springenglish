"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";

export async function removeWord(word: string): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("remove_word", { p_word: word });
  if (error) return { error: "Không bỏ được, em thử lại nhé." };
  revalidatePath("/student/vocabulary/notebook");
  return {};
}
