import type { SupabaseClient } from "@supabase/supabase-js";
import type { VocabWord } from "@/lib/vocab";

// Sổ từ và lượt ôn chỉ giữ từ với nghĩa. Ví dụ và ảnh giáo viên chọn thì lấy từ các bộ từ em xem được.
export async function addExtras(
  supabase: SupabaseClient,
  words: VocabWord[] | null,
) {
  if (!words?.length) return words;
  const [own, shared] = await Promise.all(
    ["student_word_sets", "vocab_sets"].map((table) =>
      supabase
        .from(table)
        .select("words")
        .order("created_at", { ascending: false })
        .overrideTypes<{ words: VocabWord[] }[], { merge: false }>(),
    ),
  );
  const extras = new Map<string, Pick<VocabWord, "example" | "image">>();
  // Ví dụ em tự viết được ưu tiên hơn ví dụ của giáo viên
  for (const { word, example, image } of [
    ...(own.data ?? []),
    ...(shared.data ?? []),
  ].flatMap((set) => set.words)) {
    if (!example && !image) continue;
    const key = word.trim().toLowerCase();
    const before = extras.get(key);
    extras.set(key, {
      example: before?.example || example,
      image: before?.image || image,
    });
  }
  return words.map((item) => ({
    ...item,
    ...extras.get(item.word.trim().toLowerCase()),
  }));
}
