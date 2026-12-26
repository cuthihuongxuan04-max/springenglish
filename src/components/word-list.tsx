import type { ReactNode } from "react";
import SpeakButton from "@/components/speak-button";
import { WordImage, WordImageButton } from "@/components/word-images";
import type { VocabWord } from "@/lib/vocab";

export default function WordList({
  words,
  pickImages = false,
  tools,
}: {
  words: VocabWord[];
  // Có nút máy ảnh để chọn ảnh cho từng từ, chỉ dùng bên trong WordImages
  pickImages?: boolean;
  tools?: (word: string) => ReactNode;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {words.map(({ word, ipa, meaning, example }) => (
        <li
          key={word}
          className="flex items-center gap-3 rounded-2xl bg-background px-4 py-3"
        >
          <SpeakButton word={word} />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <b className="text-accent-dark">{word}</b>{" "}
            {ipa && (
              <span className="font-ipa text-sm text-foreground/70">
                /{ipa}/
              </span>
            )}
            <span className="block text-sm">{meaning}</span>
            {example && (
              <span lang="en" className="block text-sm text-foreground/70">
                {example}
              </span>
            )}
            {!pickImages && <WordImage word={word} className="mt-1 max-h-20" />}
          </span>
          {pickImages && <WordImageButton word={word} />}
          {tools?.(word)}
        </li>
      ))}
    </ul>
  );
}
