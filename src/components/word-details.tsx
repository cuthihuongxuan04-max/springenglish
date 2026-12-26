"use client";

import { useState, type ReactNode } from "react";
import { WordImages } from "@/components/word-images";
import WordList from "@/components/word-list";
import { createClient } from "@/lib/supabase/client";
import type { VocabWord } from "@/lib/vocab";

// Danh sách từ thu gọn. Mở ra mới vẽ, không có sẵn `words` thì mở ra mới tải.
export default function WordDetails({
  label,
  words,
  pickImages,
  setId,
}: {
  label: ReactNode;
  words?: VocabWord[];
  pickImages?: boolean;
  setId?: string;
}) {
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(words);
  const [failed, setFailed] = useState(false);

  async function open() {
    setOpened(true);
    if (loaded) return;
    setFailed(false);
    const { data } = await createClient()
      .from("vocab_sets")
      .select("words")
      .eq("id", setId!)
      .maybeSingle()
      .overrideTypes<{ words: VocabWord[] }, { merge: false }>();
    if (data) setLoaded(data.words);
    else setFailed(true);
  }

  return (
    <details onToggle={(event) => event.currentTarget.open && open()}>
      <summary className="cursor-pointer break-words font-medium text-accent-dark">
        {label}
      </summary>
      <div className="mt-3">
        {opened &&
          loaded &&
          (setId ? (
            <WordImages words={loaded}>
              <WordList words={loaded} />
            </WordImages>
          ) : (
            <WordList words={loaded} pickImages={pickImages} />
          ))}
        {opened && !loaded && (
          <p className="text-sm text-foreground/70">
            {failed
              ? "Không tải được, bạn đóng rồi mở lại nhé."
              : "Đang tải..."}
          </p>
        )}
      </div>
    </details>
  );
}
