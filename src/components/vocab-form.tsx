"use client";

import { saveVocabSet } from "@/app/teacher/vocabulary/actions";
import { WordImages } from "@/components/word-images";
import WordSetForm from "@/components/word-set-form";
import { HOMEWORK_BUCKET } from "@/lib/homework";
import { createClient } from "@/lib/supabase/client";
import type { VocabSet } from "@/lib/vocab";

const noWords: VocabSet["words"] = [];

// Giáo viên giao hoặc sửa bộ từ của lớp. Ảnh giáo viên chọn thì cả lớp thấy.
export default function VocabForm({
  classId,
  set,
}: {
  classId: string;
  set?: VocabSet;
}) {
  return (
    <WordImages words={set?.words ?? noWords}>
      <WordSetForm
        set={set}
        sharedImages
        saveLabel={set ? "Lưu" : "Giao cho lớp"}
        saveImage={async (_word, file) => {
          const path = `${classId}/document/${crypto.randomUUID()}.jpg`;
          const { error } = await createClient()
            .storage.from(HOMEWORK_BUCKET)
            .upload(path, file);
          if (error) throw error;
          return path;
        }}
        save={(title, words) =>
          saveVocabSet({ id: set?.id ?? null, classId, title, words })
        }
      />
    </WordImages>
  );
}
