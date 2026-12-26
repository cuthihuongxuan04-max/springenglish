"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { HOMEWORK_BUCKET, parseFiles, type StoredFile } from "@/lib/homework";

export async function createDocument(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const title = String(formData.get("title") ?? "").trim();
  const link = String(formData.get("link") ?? "").trim();
  const files = parseFiles(formData.get("files")) ?? [];
  if (!title || title.length > 200) {
    return { error: "Tên tài liệu cần có từ 1 đến 200 ký tự." };
  }
  if (link && !/^https?:\/\/\S+$/.test(link)) {
    return { error: "Link phải bắt đầu bằng https://" };
  }

  const { error } = await supabase.rpc("create_document", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_title: title,
    p_link: link,
    p_files: files,
  });
  if (error) {
    return {
      error: error.message.includes("EMPTY_DOCUMENT")
        ? "Bạn chọn file hoặc dán link nhé."
        : "Không lưu được tài liệu, vui lòng thử lại.",
    };
  }
  revalidatePath("/teacher/documents");
  return { success: "Đã thêm tài liệu." };
}

export async function deleteDocument(id: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { data } = await supabase
    .from("class_documents")
    .select("files")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ files: StoredFile[] }, { merge: false }>();
  const { error } = await supabase.rpc("delete_document", { p_id: id });
  if (error) return { error: "Không xóa được, vui lòng thử lại." };

  if (data && data.files.length > 0) {
    await supabase.storage
      .from(HOMEWORK_BUCKET)
      .remove(data.files.map(({ path }) => path));
  }
  revalidatePath("/teacher/documents");
  return {};
}
