"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { gradeLabels } from "@/lib/units";

// Để trống là lớp IELTS và lớp khác
function parseGrade(formData: FormData) {
  const grade = String(formData.get("grade") ?? "");
  return Object.hasOwn(gradeLabels, grade) ? Number(grade) : null;
}

export async function createClass(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const name = String(formData.get("className") ?? "").trim();

  if (!name || name.length > 100) {
    return { error: "Tên lớp cần có từ 1 đến 100 ký tự." };
  }

  const { error } = await supabase.rpc("create_class", {
    class_name: name,
    p_grade: parseGrade(formData),
  });
  if (error) {
    return { error: "Không tạo được lớp, vui lòng thử lại." };
  }

  revalidatePath("/teacher");
  return { success: `Đã tạo lớp "${name}".` };
}

export async function renameClass(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const name = String(formData.get("className") ?? "").trim();
  if (!name || name.length > 100) {
    return { error: "Tên lớp cần có từ 1 đến 100 ký tự." };
  }

  const { error } = await supabase.rpc("rename_class", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_name: name,
  });
  if (error) {
    return { error: "Không đổi được tên lớp, vui lòng thử lại." };
  }

  revalidatePath("/teacher", "layout");
  return { success: "Đã đổi tên lớp." };
}

export async function setClassGrade(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const classId = String(formData.get("classId") ?? "");

  const { error } = await supabase.rpc("set_class_grade", {
    p_class_id: classId,
    p_grade: parseGrade(formData),
  });
  if (error) {
    return { error: "Không đổi được loại lớp, vui lòng thử lại." };
  }

  revalidatePath(`/teacher/classes/${classId}`);
  return { success: "Đã đổi loại lớp." };
}

export async function joinAsAssistant(
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");

  const { data: className, error } = await supabase.rpc("join_as_assistant", {
    assistant_code: String(formData.get("assistantCode") ?? ""),
  });
  if (error) {
    return {
      error: error.message.includes("CLASS_NOT_FOUND")
        ? "Không tìm thấy lớp với mã này. Bạn kiểm tra lại mã nhé."
        : "Không vào được lớp, vui lòng thử lại.",
    };
  }

  revalidatePath("/teacher");
  return { success: `Bạn đã là trợ giảng của lớp "${className}".` };
}

export async function removeAssistant(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const classId = String(formData.get("classId") ?? "");

  const { error } = await supabase.rpc("remove_assistant", {
    p_class_id: classId,
    p_assistant_id: String(formData.get("assistantId") ?? ""),
  });
  if (error) {
    return { error: "Không xóa được trợ giảng, vui lòng thử lại." };
  }

  revalidatePath(`/teacher/classes/${classId}`);
  return { success: "Đã xóa trợ giảng khỏi lớp." };
}

export async function removeStudent(
  classId: string,
  studentId: string,
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("remove_student", {
    p_class_id: classId,
    p_student_id: studentId,
  });
  if (error) {
    return { error: "Không xóa được học sinh, vui lòng thử lại." };
  }
  revalidatePath("/teacher", "layout");
  return {};
}

// Lớp chuyển vào mục "Lớp đã xóa", khôi phục lại được
export async function deleteClass(classId: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_class", { p_class_id: classId });
  if (error) {
    return { error: "Không xóa được lớp, vui lòng thử lại." };
  }
  return {};
}

export async function restoreClass(classId: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("restore_class", {
    p_class_id: classId,
  });
  if (error) {
    return { error: "Không khôi phục được lớp, vui lòng thử lại." };
  }
  revalidatePath("/teacher", "layout");
  return {};
}

// Kho file nhận tối đa 1000 đường dẫn mỗi lần, đọc danh sách cũng vậy
const FILE_BATCH = 1000;

// Xóa hẳn: dọn file trước, dọn không được thì giữ lớp lại để còn bấm lại được
export async function purgeClass(classId: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const failed = { error: "Chưa xóa hẳn được lớp, vui lòng thử lại." };
  const admin = createAdminClient();
  if (!admin) return failed;

  for (;;) {
    const { data, error } = await supabase
      .rpc("deleted_class_files", { p_class_id: classId })
      .limit(FILE_BATCH);
    if (error) return failed;
    const files = data as { bucket: string; path: string }[];
    if (files.length === 0) break;
    const { bucket } = files[0];
    const { data: removed, error: removeError } = await admin.storage
      .from(bucket)
      .remove(
        files.flatMap((file) => (file.bucket === bucket ? file.path : [])),
      );
    if (removeError || removed.length === 0) return failed;
  }

  const { error } = await supabase.rpc("purge_class", { p_class_id: classId });
  if (error) return failed;
  revalidatePath("/teacher", "layout");
  return {};
}
