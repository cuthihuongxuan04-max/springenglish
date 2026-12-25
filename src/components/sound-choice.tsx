"use client";

import { useState } from "react";
import MarkedText from "@/components/marked-text";
import { ipaSounds, SILENT, soundCombos } from "@/lib/ipa";
import { optionLetter, type UnitKey, type UnitQuestion } from "@/lib/units";

const groups = [
  ...ipaSounds,
  { label: "Âm ghép và âm câm", symbols: soundCombos },
];

export function Sound({ symbol }: { symbol: string }) {
  return symbol === SILENT ? (
    <span>{SILENT}</span>
  ) : (
    <span className="font-ipa">/{symbol}/</span>
  );
}

// Bài phát âm: chọn âm IPA cho phần gạch chân của mọi từ rồi mới chọn được đáp án
export default function SoundChoice({
  question,
  value,
  sounds,
  correct,
  onAnswer,
  onSounds,
}: {
  question: UnitQuestion;
  value: string;
  sounds: string[];
  correct?: UnitKey;
  onAnswer: (value: string) => void;
  onSounds: (sounds: string[]) => void;
}) {
  // Từ đang chọn âm, null là bảng IPA đang đóng
  const [open, setOpen] = useState<number | null>(null);
  const ready = question.options.every((_, index) => sounds[index]);

  function pick(symbol: string) {
    const next = question.options.map((_, index) =>
      index === open ? symbol : (sounds[index] ?? ""),
    );
    onSounds(next);
    const waiting = next.findIndex((item) => !item);
    setOpen(waiting === -1 ? null : waiting);
  }

  return (
    <div role="group" aria-label={`Câu ${question.label}`} className="min-w-0">
      <p className="mb-2 break-words">
        <span className="font-bold">{question.label}.</span>{" "}
        <MarkedText text={question.text} />
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {question.options.map((option, index) => {
          const letter = optionLetter(index);
          const picked = value === letter;
          const answer = correct?.accepted[0];
          const sound = sounds[index];
          const rightSound = correct?.ipa?.[index];
          const color =
            answer === letter
              ? "border-accent-dark bg-accent/40"
              : answer && picked
                ? "border-red-600 bg-red-50"
                : picked
                  ? "border-accent-dark bg-accent-dark/10"
                  : "border-accent-dark/20";
          return (
            <div
              key={letter}
              className={`flex min-w-0 items-center gap-2 rounded-xl border pr-2 ${color}`}
            >
              <button
                type="button"
                disabled={!!correct}
                aria-pressed={picked}
                onClick={() => (ready ? onAnswer(letter) : setOpen(index))}
                className="flex min-w-0 flex-1 gap-2 py-2 pl-3 text-left"
              >
                <span className="font-bold">{letter}.</span>
                <MarkedText text={option} />
              </button>
              {correct ? (
                <span className="shrink-0 text-right text-sm">
                  {sound && (
                    <span
                      className={
                        !rightSound
                          ? ""
                          : sound === rightSound
                            ? "text-accent-dark"
                            : "text-red-600 line-through"
                      }
                    >
                      <Sound symbol={sound} />
                    </span>
                  )}
                  {rightSound && sound !== rightSound && (
                    <span className="ml-1 text-accent-dark">
                      <Sound symbol={rightSound} />
                    </span>
                  )}
                </span>
              ) : (
                <button
                  type="button"
                  aria-expanded={open === index}
                  aria-label={
                    sound
                      ? `Đổi âm của từ ${letter}, đang chọn ${sound}`
                      : `Chọn âm cho từ ${letter}`
                  }
                  onClick={() => setOpen(open === index ? null : index)}
                  className={`min-w-14 shrink-0 rounded-lg border px-2 py-1 ${
                    open === index
                      ? "border-accent-dark bg-accent-dark text-white"
                      : sound
                        ? "border-accent-dark/40 bg-accent/30 text-accent-dark"
                        : "border-dashed border-accent-dark/50 text-accent-dark"
                  }`}
                >
                  {sound ? <Sound symbol={sound} /> : "IPA"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!correct && open !== null && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-background p-3">
          <p className="text-sm">
            Phần gạch chân của từ{" "}
            <span className="font-bold">
              {optionLetter(open)}. <MarkedText text={question.options[open]} />
            </span>{" "}
            đọc là âm nào?
          </p>
          {groups.map((group) => (
            <div key={group.label}>
              <p className="mb-1 text-xs text-foreground/70">{group.label}</p>
              <div className="flex flex-wrap gap-1">
                {group.symbols.map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    aria-pressed={sounds[open] === symbol}
                    onClick={() => pick(symbol)}
                    className={`h-10 min-w-10 rounded-lg border px-2 ${
                      symbol === SILENT ? "text-sm" : "font-ipa text-base"
                    } ${
                      sounds[open] === symbol
                        ? "border-accent-dark bg-accent-dark text-white"
                        : "border-accent-dark/20 bg-card hover:bg-accent-dark/10"
                    }`}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
