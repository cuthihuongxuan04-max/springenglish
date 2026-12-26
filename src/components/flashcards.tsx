"use client";

import { useState } from "react";
import SpeakButton from "@/components/speak-button";
import {
  Finish,
  Progress,
  useWordReview,
  type ModeProps,
} from "@/components/word-review";
import { shuffle, speak } from "@/lib/vocab";

const faceClass =
  "col-start-1 row-start-1 flex min-h-72 flex-col items-center justify-center gap-2 rounded-3xl border border-accent-dark/10 bg-background px-6 py-14 text-center backface-hidden [overflow-wrap:anywhere]";

const toggleClass =
  "rounded-full border px-4 py-2 font-medium aria-pressed:border-accent-dark aria-pressed:bg-accent-dark/10 border-accent-dark/20 text-accent-dark";

// Từ chưa nhớ quay lại cuối lượt đến khi nhớ
export default function Flashcards(props: ModeProps) {
  const { words } = props;
  const { results, record, notice } = useWordReview();
  const [queue, setQueue] = useState(words);
  const [turn, setTurn] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [meaningFirst, setMeaningFirst] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const card = queue[0];

  if (!card) return <Finish {...props} results={results} notice={notice} />;

  function answer(known: boolean) {
    const rest = known ? queue.slice(1) : [...queue.slice(1), card];
    setQueue(rest);
    setFlipped(false);
    setTurn(turn + 1);
    record(card, known);
    if (autoSpeak && !meaningFirst && rest[0]) speak(rest[0].word);
  }

  function flip() {
    setFlipped(!flipped);
    // Vừa lật từ nghĩa sang từ tiếng Anh
    if (autoSpeak && meaningFirst && !flipped) speak(card.word);
  }

  const word = (
    <>
      <span className="text-3xl font-bold text-accent-dark sm:text-4xl">
        {card.word}
      </span>
      {card.ipa && (
        <span className="font-ipa text-lg text-foreground/70">
          /{card.ipa}/
        </span>
      )}
    </>
  );
  const meaning = (
    <span className="text-xl font-medium sm:text-2xl">{card.meaning}</span>
  );
  return (
    <div className="flex flex-col gap-4">
      <Progress done={words.length - queue.length} total={words.length} />
      <div className="relative perspective-distant">
        {/* key: thẻ mới hiện mặt trước ngay, không quay ngược làm lộ nghĩa */}
        <button
          key={turn}
          type="button"
          onClick={flip}
          aria-label={flipped ? "Lật về mặt trước" : "Lật thẻ"}
          className="block w-full"
        >
          <span
            className={`grid transition-transform duration-500 transform-3d motion-reduce:transition-none ${flipped ? "rotate-y-180" : ""}`}
          >
            <span aria-hidden={flipped} className={faceClass}>
              {meaningFirst ? meaning : word}
            </span>
            <span
              aria-hidden={!flipped}
              className={`${faceClass} rotate-y-180`}
            >
              {meaningFirst ? word : meaning}
            </span>
          </span>
        </button>
        <span className="absolute right-3 top-3">
          <SpeakButton word={card.word} />
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 font-medium">
        <button
          type="button"
          onClick={() => answer(false)}
          className="rounded-full border border-red-600/30 px-4 py-3 text-red-600"
        >
          Chưa nhớ
        </button>
        <button
          type="button"
          onClick={() => answer(true)}
          className="rounded-full bg-accent-dark px-4 py-3 text-white"
        >
          Đã nhớ
        </button>
      </div>
      <div className="flex flex-wrap justify-center gap-2 text-sm">
        <button
          type="button"
          onClick={() => {
            setQueue(shuffle(queue));
            setFlipped(false);
            setTurn(turn + 1);
          }}
          className={toggleClass}
        >
          Trộn thẻ
        </button>
        <button
          type="button"
          aria-pressed={meaningFirst}
          onClick={() => {
            setMeaningFirst(!meaningFirst);
            setFlipped(false);
            setTurn(turn + 1);
          }}
          className={toggleClass}
        >
          Hiện nghĩa trước
        </button>
        <button
          type="button"
          aria-pressed={autoSpeak}
          onClick={() => {
            setAutoSpeak(!autoSpeak);
            if (!autoSpeak && (!meaningFirst || flipped)) speak(card.word);
          }}
          className={toggleClass}
        >
          Tự đọc từ
        </button>
      </div>
      {notice}
    </div>
  );
}
