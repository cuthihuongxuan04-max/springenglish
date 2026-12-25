"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { fromInputTime } from "@/lib/dates";

export async function saveReviewDue(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const value = String(formData.get("reviewDue") ?? "");
  const dueAt = value ? fromInputTime(value) : null;
  if (dueAt && !(dueAt.getTime() > Date.now())) {
    return { error: "Hạn nhận xét phải sau thời điểm hiện tại." };
  }
  const { error } = await supabase.rpc("set_review_due", {
    p_kind: String(formData.get("kind") ?? ""),
    p_id: String(formData.get("id") ?? ""),
    p_due_at: dueAt?.toISOString() ?? null,
  });
  if (error) {
    return { error: "Không lưu được hạn nhận xét, vui lòng thử lại." };
  }
  revalidatePath("/teacher", "layout");
  return {
    success: dueAt
      ? "Đã lưu. Nút chuông sẽ nhắc khi còn học sinh chờ nhận xét."
      : "Đã bỏ hạn nhận xét.",
  };
}
