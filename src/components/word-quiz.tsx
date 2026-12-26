"use client";

import { useState } from "react";
import SpeakButton from "@/components/speak-button";
import {
  Finish,
  Progress,
  useWordReview,
  type ModeProps,
} from "@/components/word-review";
import WordExample from "@/components/word-example";
import { WordImage } from "@/components/word-images";
import { makeQuiz } from "@/lib/vocab";

const NEXT_AFTER_MS = 600;

// Chọn nghĩa của từ hoặc chọn từ của nghĩa. Câu sai quay lại ở cuối lượt.
export default function WordQuiz(
  props: ModeProps & { pool: ModeProps["words"] },
) {
  const { words, pool } = props;
  const { results, record, notice } = useWordReview();
  const [queue, setQueue] = useState(() => makeQuiz(words, pool));
  const [chosen, setChosen] = useState<string>();
  const question = queue[0];

  if (!question) return <Finish {...props} results={results} notice={notice} />;
  const { card, askWord, options } = question;

  function next(known: boolean) {
    setChosen(undefined);
    setQueue((before) =>
      known ? before.slice(1) : [...before.slice(1), before[0]],
    );
  }

  function choose(word: string) {
    if (chosen !== undefined) return;
    const known = word === card.word;
    setChosen(word);
    record(card, known);
    if (known) setTimeout(() => next(true), NEXT_AFTER_MS);
  }

  return (
    <div className="flex flex-col gap-4">
      <Progress done={words.length - queue.length} total={words.length} />
      <div className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-3xl bg-background px-5 py-6 text-center [overflow-wrap:anywhere]">
        {askWord ? (
          <>
            <span className="text-2xl font-bold text-accent-dark">
              {card.word}
            </span>
            {card.ipa && (
              <span className="font-ipa text-foreground/70">/{card.ipa}/</span>
            )}
            <SpeakButton word={card.word} />
          </>
        ) : (
          <>
            <WordImage word={card.word} className="max-h-36" />
            <span className="text-xl font-medium">{card.meaning}</span>
            <WordExample card={card} />
          </>
        )}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {options.map(({ word, meaning }) => {
          const right = chosen !== undefined && word === card.word;
          const wrong = chosen === word && !right;
          return (
            <li key={word}>
              <button
                type="button"
                onClick={() => choose(word)}
                className={`h-full w-full rounded-2xl border px-4 py-4 text-left font-medium [overflow-wrap:anywhere] ${
                  right
                    ? "border-accent-dark bg-accent-dark text-white"
                    : wrong
                      ? "border-red-600 bg-red-50 text-red-600"
                      : "border-accent-dark/20 bg-card hover:bg-accent/30"
                }`}
              >
                {askWord ? meaning : word}
              </button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite">
        {chosen !== undefined && chosen !== card.word && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              <b className="text-accent-dark">{card.word}</b>: {card.meaning}
            </p>
            <button
              type="button"
              onClick={() => next(false)}
              className="rounded-full bg-accent-dark px-6 py-3 text-sm font-medium text-white"
            >
              Tiếp
            </button>
          </div>
        )}
      </div>
      {notice}
    </div>
  );
}
