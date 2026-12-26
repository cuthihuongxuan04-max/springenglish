"use client";

import { useState, type FormEvent } from "react";
import SpeakButton from "@/components/speak-button";
import { inputClass } from "@/components/field";
import {
  Finish,
  Progress,
  useWordReview,
  type ModeProps,
} from "@/components/word-review";
import WordExample from "@/components/word-example";
import { WordImage } from "@/components/word-images";
import { sameWord, shuffle } from "@/lib/vocab";

// Xem nghĩa hoặc nghe rồi gõ lại từ. Từ sai quay lại ở cuối lượt.
export default function WordTyping(props: ModeProps) {
  const { words } = props;
  const { results, record, notice } = useWordReview();
  const [queue, setQueue] = useState(() => shuffle(words));
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<"right" | "wrong">();
  const card = queue[0];

  if (!card) return <Finish {...props} results={results} notice={notice} />;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (checked) {
      setQueue(
        checked === "right" ? queue.slice(1) : [...queue.slice(1), card],
      );
      setText("");
      setChecked(undefined);
      return;
    }
    if (!text.trim()) return;
    const known = sameWord(text, card.word);
    setChecked(known ? "right" : "wrong");
    record(card, known);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Progress done={words.length - queue.length} total={words.length} />
      <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-3xl bg-background px-5 py-6 text-center [overflow-wrap:anywhere]">
        <WordImage word={card.word} className="max-h-36" />
        <span className="text-xl font-medium">{card.meaning}</span>
        <WordExample card={card} />
        <SpeakButton word={card.word} />
      </div>
      <input
        // Mỗi từ một ô mới để con trỏ luôn nằm sẵn trong ô
        key={results.length + queue.length}
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        readOnly={checked !== undefined}
        aria-label="Gõ từ tiếng Anh"
        placeholder="Gõ từ tiếng Anh"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={`${inputClass} text-center text-xl`}
      />
      <p aria-live="polite" className="text-center empty:-mt-4">
        {checked === "right" && <b className="text-accent-dark">Đúng rồi!</b>}
        {checked === "wrong" && (
          <>
            <span className="text-red-600">Chưa đúng. </span>
            Đáp án: <b className="text-accent-dark">{card.word}</b>
          </>
        )}
      </p>
      <div className="flex justify-center gap-3 text-sm font-medium">
        {!checked && (
          <button
            type="button"
            onClick={() => {
              setChecked("wrong");
              record(card, false);
            }}
            className="rounded-full border border-accent-dark/30 px-5 py-3 text-accent-dark"
          >
            Không nhớ
          </button>
        )}
        <button
          type="submit"
          className="rounded-full bg-accent-dark px-6 py-3 text-white"
        >
          {checked ? "Tiếp" : "Kiểm tra"}
        </button>
      </div>
      {notice}
    </form>
  );
}
