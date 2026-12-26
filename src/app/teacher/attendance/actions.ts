"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { formatDate, isDate } from "@/lib/dates";

export async function saveAttendance(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const heldOn = formData.get("heldOn");
  if (!isDate(heldOn)) {
    return { error: "Ngày học không đúng." };
  }

  const studentsWith = (status: string) =>
    [...formData]
      .filter(([name, value]) => name.startsWith("status-") && value === status)
      .map(([name]) => name.slice("status-".length));

  const { error } = await supabase.rpc("save_attendance", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_held_on: heldOn,
    p_present: studentsWith("present"),
    p_absent: studentsWith("absent"),
    p_excused: studentsWith("excused"),
  });
  if (error) {
    if (error.message.includes("NO_STUDENTS")) {
      return { error: "Cần ít nhất một học sinh có mặt hoặc vắng." };
    }
    if (error.message.includes("FUTURE_DATE")) {
      return { error: "Chưa điểm danh được cho ngày trong tương lai." };
    }
    return { error: "Không lưu được điểm danh, vui lòng thử lại." };
  }

  revalidatePath("/teacher/attendance");
  return { success: `Đã lưu điểm danh ngày ${formatDate(heldOn)}.` };
}

export async function deleteSession(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_session", {
    p_session_id: String(formData.get("sessionId") ?? ""),
  });
  if (error) {
    return { error: "Không xóa được buổi học, vui lòng thử lại." };
  }

  revalidatePath("/teacher/attendance");
  return { success: "Đã xóa buổi học." };
}
