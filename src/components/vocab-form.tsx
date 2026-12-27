"use client";

import { useState } from "react";
import { saveVocabSet } from "@/app/teacher/vocabulary/actions";
import Field, { inputClass } from "@/components/field";
import { WordImages } from "@/components/word-images";
import WordSetForm from "@/components/word-set-form";
import { toInputTime } from "@/lib/dates";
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
  set?: VocabSet & { due_at: string | null };
}) {
  const [due, setDue] = useState(set?.due_at ? toInputTime(set.due_at) : "");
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
        save={async (title, words) => {
          const result = await saveVocabSet({
            id: set?.id ?? null,
            classId,
            title,
            words,
            due,
          });
          if (!set && result.success) setDue("");
          return result;
        }}
      >
        <Field label="Hạn học xong, không bắt buộc">
          <input
            type="datetime-local"
            value={due}
            onChange={(event) => setDue(event.target.value)}
            className={inputClass}
          />
        </Field>
      </WordSetForm>
    </WordImages>
  );
}
