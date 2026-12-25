"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";

export async function joinClass(
  _state: FormState,
  formData: FormData
): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const code = String(formData.get("classCode") ?? "").trim();

  const { data: className, error } = await supabase.rpc("join_class", {
    class_code: code,
  });

  if (error) {
    return {
      error: error.message.includes("CLASS_NOT_FOUND")
        ? "Không tìm thấy lớp với mã này. Em kiểm tra lại mã nhé."
        : "Không tham gia được lớp, vui lòng thử lại.",
    };
  }

  revalidatePath("/student");
  return { success: `Em đã ở trong lớp "${className}".` };
}
