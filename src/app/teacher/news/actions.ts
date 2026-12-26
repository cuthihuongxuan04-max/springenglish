"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { announcementNotes, notifyAnnouncement } from "@/lib/notify";

export async function createAnnouncement(
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const classId = String(formData.get("classId") ?? "");
  // Trình duyệt gửi xuống dòng là hai ký tự, đếm một thôi
  const content = String(formData.get("content") ?? "")
    .replaceAll("\r\n", "\n")
    .trim();
  if (!content) return { error: "Bạn chưa viết nội dung thông báo." };
  if (content.length > 3000) {
    return { error: "Thông báo dài tối đa 3000 ký tự." };
  }

  const { error } = await supabase.rpc("create_announcement", {
    p_class_id: classId,
    p_content: content,
  });
  if (error) return { error: "Không gửi được thông báo, vui lòng thử lại." };

  revalidatePath("/teacher/news");
  return {
    success:
      announcementNotes[await notifyAnnouncement(supabase, classId, content)],
  };
}

export async function deleteAnnouncement(id: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_announcement", { p_id: id });
  if (error) return { error: "Không xóa được, vui lòng thử lại." };
  revalidatePath("/teacher/news");
  return {};
}
