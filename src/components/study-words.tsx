"use client";

import { useState } from "react";
import Flashcards from "@/components/flashcards";
import WordMatch from "@/components/word-match";
import WordQuiz from "@/components/word-quiz";
import WordTyping from "@/components/word-typing";
import type { VocabWord } from "@/lib/vocab";

const modes = [
  { id: "cards", label: "Lật thẻ" },
  { id: "quiz", label: "Trắc nghiệm", several: true },
  { id: "typing", label: "Gõ từ" },
  { id: "match", label: "Ghép cặp", several: true },
] as const;

// Bốn cách học cùng một bộ từ
export default function StudyWords({
  words,
  backHref,
}: {
  words: VocabWord[];
  backHref: string;
}) {
  const [mode, setMode] = useState<(typeof modes)[number]["id"]>("cards");
  const [round, setRound] = useState({ number: 0, words });

  const start = (next: VocabWord[]) =>
    setRound({ number: round.number + 1, words: next });
  const props = { words: round.words, backHref, onRestart: start };
  const key = `${mode}-${round.number}`;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div
        role="group"
        aria-label="Cách học"
        className="grid grid-cols-2 gap-2 text-sm font-medium sm:grid-cols-4"
      >
        {modes
          // Trắc nghiệm và ghép cặp cần ít nhất hai từ
          .filter((item) => !("several" in item) || words.length > 1)
          .map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === mode}
              onClick={() => {
                setMode(id);
                start(words);
              }}
              className={`rounded-2xl border px-3 py-3 ${
                id === mode
                  ? "border-accent-dark bg-accent-dark/10 text-accent-dark"
                  : "border-accent-dark/20 text-foreground/70"
              }`}
            >
              {label}
            </button>
          ))}
      </div>
      {mode === "cards" && <Flashcards key={key} {...props} />}
      {mode === "quiz" && <WordQuiz key={key} {...props} pool={words} />}
      {mode === "typing" && <WordTyping key={key} {...props} />}
      {mode === "match" && <WordMatch key={key} {...props} />}
    </div>
  );
}
