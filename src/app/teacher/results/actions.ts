"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { isDate } from "@/lib/dates";
import { testSkills } from "@/lib/progress";

export async function saveMiniTest(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const title = String(formData.get("title") ?? "").trim();
  const heldOn = formData.get("heldOn");
  if (!title || title.length > 200) {
    return { error: "Tên bài cần có từ 1 đến 200 ký tự." };
  }
  if (!isDate(heldOn)) {
    return { error: "Ngày kiểm tra không đúng." };
  }

  const scores = [];
  for (const studentId of formData.getAll("studentId")) {
    const row: Record<string, string | number> = {
      student_id: String(studentId),
    };
    for (const skill of testSkills) {
      const raw = String(formData.get(`${skill}-${studentId}`) ?? "").trim();
      if (!raw) continue;
      const score = Number(raw);
      if (!(score >= 0 && score <= 10)) {
        return { error: "Điểm phải từ 0 đến 10." };
      }
      row[skill] = score;
    }
    if (Object.keys(row).length > 1) scores.push(row);
  }
  if (scores.length === 0) {
    return { error: "Cần nhập điểm cho ít nhất một học sinh." };
  }

  const { error } = await supabase.rpc("save_mini_test", {
    p_test_id: formData.get("testId") || null,
    p_class_id: String(formData.get("classId") ?? ""),
    p_title: title,
    p_held_on: heldOn,
    p_scores: scores,
  });
  if (error) {
    return {
      error: error.message.includes("FUTURE_DATE")
        ? "Ngày kiểm tra không được ở tương lai."
        : "Không lưu được điểm, vui lòng thử lại.",
    };
  }

  revalidatePath("/teacher/results", "layout");
  return { success: `Đã lưu điểm "${title}".` };
}

export async function deleteMiniTest(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_mini_test", {
    p_test_id: String(formData.get("testId") ?? ""),
  });
  if (error) {
    return { error: "Không xóa được bài, vui lòng thử lại." };
  }

  revalidatePath("/teacher/results", "layout");
  return {};
}

export async function saveComment(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const comment = String(formData.get("comment") ?? "").trim();
  // Để nguyên nhận xét tự động thì không lưu, để nó còn tự cập nhật khi có điểm mới
  const unchanged = comment === String(formData.get("autoComment") ?? "").trim();

  const { error } = await supabase.rpc("save_report_comment", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_student_id: String(formData.get("studentId") ?? ""),
    p_period: Number(formData.get("period")),
    p_comment: unchanged ? "" : comment,
  });
  if (error) {
    return { error: "Không lưu được nhận xét, vui lòng thử lại." };
  }

  revalidatePath("/teacher/results", "layout");
  return { success: "Đã lưu nhận xét." };
}
