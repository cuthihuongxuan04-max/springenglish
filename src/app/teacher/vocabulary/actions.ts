"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { fromInputTime, toInputTime } from "@/lib/dates";
import { HOMEWORK_BUCKET } from "@/lib/homework";
import { MAX_EXAMPLE, type VocabWord } from "@/lib/vocab";

type Client = Awaited<ReturnType<typeof requireArea>>["supabase"];

async function savedSet(supabase: Client, id: string) {
  const { data } = await supabase
    .from("vocab_sets")
    .select("words, due_at")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      { words: VocabWord[]; due_at: string | null },
      { merge: false }
    >();
  return {
    images: data?.words.flatMap(({ image }) => image ?? []) ?? [],
    due: data?.due_at ? toInputTime(data.due_at) : "",
  };
}

// Dọn ảnh không còn dùng. Không dọn được thì thôi, không ảnh hưởng gì đến lớp.
async function removeImages(supabase: Client, paths: string[]) {
  if (paths.length > 0) {
    await supabase.storage.from(HOMEWORK_BUCKET).remove(paths);
  }
}

// Database kiểm tra lại quyền và từng từ
export async function saveVocabSet(input: {
  id: string | null;
  classId: string;
  title: string;
  words: VocabWord[];
  // Giờ Việt Nam từ ô chọn ngày, "" là không đặt hạn
  due: string;
}): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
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
    return { error: "Có câu ví dụ dài quá, vui lòng viết ngắn lại." };
  }
  const folder = `${input.classId}/document/`;
  if (
    input.words.some(
      ({ image }) =>
        image &&
        !(
          image.startsWith(folder) &&
          /^[0-9a-f-]{36}\.jpg$/.test(image.slice(folder.length))
        ),
    )
  ) {
    return { error: "Có ảnh không hợp lệ, vui lòng chọn lại ảnh." };
  }
  const before = input.id
    ? await savedSet(supabase, input.id)
    : { images: [], due: "" };
  const due = input.due ? fromInputTime(input.due) : null;
  const dueChanged = input.due !== before.due;
  if (
    dueChanged &&
    due &&
    !(due.getTime() > Date.now()) // giờ không hợp lệ cũng rơi vào đây
  ) {
    return { error: "Hạn học phải sau thời điểm hiện tại." };
  }
  const { data: id, error } = await supabase.rpc("save_vocab_set", {
    p_id: input.id,
    p_class_id: input.classId,
    p_title: title,
    p_words: input.words,
  });
  if (error) return { error: "Không lưu được bộ từ, vui lòng thử lại." };
  const used = new Set(input.words.map(({ image }) => image));
  await removeImages(
    supabase,
    before.images.filter((path) => !used.has(path)),
  );
  const dueResult = dueChanged
    ? await supabase.rpc("set_vocab_due", { p_id: id, p_due_at: due })
    : null;
  revalidatePath("/teacher/vocabulary", "layout");
  if (dueResult?.error) {
    return {
      success: "Đã lưu bộ từ nhưng chưa lưu được hạn, bạn mở Sửa đặt lại nhé.",
    };
  }
  return { success: input.id ? "Đã lưu." : "Đã giao bộ từ cho lớp." };
}

export async function deleteVocabSet(id: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { images } = await savedSet(supabase, id);
  const { error } = await supabase.rpc("delete_vocab_set", { p_id: id });
  if (error) return { error: "Không xóa được, vui lòng thử lại." };
  await removeImages(supabase, images);
  revalidatePath("/teacher/vocabulary");
  return {};
}
