"use client";

import { useRouter } from "next/navigation";
import { useContext } from "react";
import { saveWordSet } from "@/app/student/vocabulary/actions";
import { ImagesContext } from "@/components/word-images";
import WordSetForm from "@/components/word-set-form";
import type { VocabSet } from "@/lib/vocab";

// Học sinh tự tạo hoặc sửa bộ từ, lưu xong thì mở luôn bộ đó để học
export default function OwnSetForm({
  classId,
  set,
}: {
  classId: string;
  set?: VocabSet;
}) {
  const router = useRouter();
  const images = useContext(ImagesContext)!;
  return (
    <WordSetForm
      set={set}
      saveLabel="Lưu bộ từ"
      saveImage={images.change}
      removeImage={images.change}
      save={async (title, words) => {
        const { id, error } = await saveWordSet({
          id: set?.id ?? null,
          title,
          words,
        });
        if (!id) return { error: error ?? "Không lưu được bộ từ" };
        router.push(`/student/vocabulary/mine/${id}?class=${classId}`);
        return {};
      }}
    />
  );
}
