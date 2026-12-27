"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { parseFiles } from "@/lib/homework";
import { sendHomeworkWarnings } from "@/lib/warnings";

export async function submitHomework(formData: FormData): Promise<FormState> {
  const { supabase, userId } = await requireArea("student");
  const assignmentId = String(formData.get("assignmentId") ?? "");

  const answers = formData.getAll("answer").map(String);
  const { error } = await supabase.rpc("submit_homework", {
    p_assignment_id: assignmentId,
    p_content: String(formData.get("content") ?? ""),
    p_files: parseFiles(formData.get("files")),
    p_answers: answers.length > 0 ? answers : null,
  });
  if (error) {
    if (error.message.includes("EMPTY_SUBMISSION")) {
      return {
        error: "Em chưa làm gì cả. Em hãy điền bài hoặc chọn file để nộp.",
      };
    }
    if (error.message.includes("ALREADY_GRADED")) {
      return { error: "Bài đã được chấm nên không nộp lại được." };
    }
    if (error.message.includes("INVALID_ANSWERS")) {
      return {
        error:
          "Phiếu trả lời vừa được giáo viên đổi. Em tải lại trang rồi điền lại nhé.",
      };
    }
    return { error: "Không nộp được bài, em thử lại nhé." };
  }

  // Nộp muộn thì gửi email cảnh báo, chạy sau khi đã trả lời để em không phải chờ
  after(async () => {
    try {
      await sendHomeworkWarnings({ assignmentId, studentId: userId });
    } catch (error) {
      console.error("Không gửi được cảnh báo nộp muộn:", error);
    }
  });

  revalidatePath("/student/homework", "layout");
  return { success: "Đã nộp bài." };
}

// Bài nghe dưới 70%: nộp phần điền lại script
export async function submitScriptPractice(
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("submit_script_practice", {
    p_assignment_id: String(formData.get("assignmentId") ?? ""),
    p_answers: formData.getAll("answer").map(String),
  });
  if (error) {
    if (error.message.includes("INCOMPLETE")) {
      return { error: "Em còn chỗ chưa điền. Em nghe lại rồi điền hết nhé." };
    }
    if (error.message.includes("INVALID_ANSWERS")) {
      return {
        error: "Giáo viên vừa sửa phần này. Em tải lại trang rồi điền lại nhé.",
      };
    }
    if (!error.message.includes("NOT_NEEDED")) {
      return { error: "Không nộp được, em thử lại nhé." };
    }
  }
  revalidatePath("/student/homework", "layout");
  return {};
}

// Em đã xem hết lời giải của bài phải điền lại script
export async function finishScriptPractice(
  assignmentId: string,
): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("finish_script_practice", {
    p_assignment_id: assignmentId,
  });
  if (error) return { error: "Chưa lưu được, em thử lại nhé." };
  revalidatePath("/student", "layout");
  return {};
}

// Em nộp bản sửa của bài viết đã được trả
export async function reviseEssay(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("revise_essay", {
    p_assignment_id: String(formData.get("assignmentId") ?? ""),
    p_content: String(formData.get("content") ?? ""),
  });
  if (error) {
    return {
      error: error.message.includes("NOT_REVISED")
        ? "Bài chưa có gì thay đổi. Em sửa các chỗ cô đánh dấu rồi nộp nhé."
        : error.message.includes("NOT_RETURNED")
          ? "Em đã nộp bản sửa rồi, tải lại trang nhé."
          : "Không nộp được bài, em thử lại nhé.",
    };
  }
  revalidatePath("/student", "layout");
  return { success: "Đã nộp bản sửa." };
}
