import type { ReactNode } from "react";
import SpeakButton from "@/components/speak-button";
import type { VocabWord } from "@/lib/vocab";

export default function WordList({
  words,
  tools,
}: {
  words: VocabWord[];
  tools?: (word: string) => ReactNode;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {words.map(({ word, ipa, meaning }) => (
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
          </span>
          {tools?.(word)}
        </li>
      ))}
    </ul>
  );
}
