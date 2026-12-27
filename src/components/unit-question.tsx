"use client";

import { useId, useState } from "react";
import { inputClass } from "@/components/field";
import MarkedText from "@/components/marked-text";
import SoundChoice from "@/components/sound-choice";
import {
  blankPattern,
  kinds,
  optionLetter,
  splitExplain,
  splitWords,
  type Kind,
  type UnitAnswer,
  type UnitKey,
  type UnitQuestion,
} from "@/lib/units";

type Fix = { word: number | null; fix: string };

// Tắt gợi ý và tự sửa lỗi của bàn phím vì đây là bài kiểm tra chính tả
const plainInput = {
  maxLength: 300,
  autoComplete: "off",
  autoCapitalize: "none",
  autoCorrect: "off",
  spellCheck: false,
} as const;

export function emptyAnswer(kind: Kind): UnitAnswer {
  return kind === "fix" ? { word: null, fix: "" } : "";
}

export function isBlank(answer: UnitAnswer) {
  return typeof answer === "string"
    ? !answer.trim()
    : answer.word === null || !answer.fix.trim();
}

// Phần trả lời của một câu. Có correct là đã chấm: khóa lại và tô đáp án.
// Bài nối chỉ dùng được ở đây khi đã đổi thành câu trắc nghiệm.
export function QuestionInput({
  kind,
  question,
  value,
  correct,
  savedSounds,
  onChange,
  onSounds,
}: {
  kind: Kind;
  question: UnitQuestion;
  value: UnitAnswer;
  correct?: UnitKey;
  savedSounds?: string[];
  onChange: (value: UnitAnswer) => void;
  onSounds?: (sounds: string[]) => void;
}) {
  // Âm IPA em chọn cho từng từ ở bài phát âm
  const [sounds, setSounds] = useState<string[]>(savedSounds ?? []);
  const { format } = kinds[kind];

  if (kind === "sound") {
    return (
      <SoundChoice
        question={question}
        value={value as string}
        sounds={sounds}
        correct={correct}
        onAnswer={onChange}
        onSounds={(next) => {
          setSounds(next);
          onSounds?.(next);
        }}
      />
    );
  }
  if (format === "fill") {
    return (
      <Fill
        question={question}
        value={value as string}
        disabled={!!correct}
        onChange={onChange}
      />
    );
  }
  if (format === "write") {
    return (
      <label className="block">
        <span className="mb-2 block whitespace-pre-line break-words">
          <span className="font-bold">{question.label}.</span>{" "}
          <MarkedText text={question.text} />
        </span>
        <textarea
          {...plainInput}
          lang="en"
          rows={2}
          value={value as string}
          disabled={!!correct}
          onChange={(event) => onChange(event.target.value)}
          className={`${inputClass} w-full`}
        />
      </label>
    );
  }
  if (format === "fix") {
    return (
      <FixSentence
        question={question}
        value={value as Fix}
        correct={correct}
        onChange={onChange}
      />
    );
  }
  // Bài nối trả lời bằng chính nội dung đáp án, không phải bằng chữ cái
  const byText = format === "match" || format === "collocation";
  const toLetter = (answer: string) =>
    byText ? (optionLetter(question.options.indexOf(answer)) ?? "") : answer;
  return (
    <Choice
      question={question}
      value={toLetter(value as string)}
      correct={correct && toLetter(correct.accepted[0])}
      meanings={byText ? [] : splitExplain(correct?.explain).meanings}
      onChange={(letter) =>
        onChange(byText ? question.options["ABCD".indexOf(letter)] : letter)
      }
    />
  );
}

export function Verdict({
  right,
  answer,
  explain,
}: {
  right: boolean;
  answer: string;
  explain?: string;
}) {
  const { translation, notes } = splitExplain(explain);
  return (
    <div className="mt-2 flex flex-col gap-1 break-words text-sm">
      <p
        className={`font-medium ${right ? "text-accent-dark" : "text-red-600"}`}
      >
        {right ? "✓ Đúng" : "✗ Sai"}
      </p>
      <p className="whitespace-pre-line text-accent-dark">
        <span className="font-medium">Đáp án:</span>{" "}
        <MarkedText text={answer} />
      </p>
      {translation && (
        <p className="whitespace-pre-line">
          <span className="font-medium">Dịch nghĩa:</span> {translation}
        </p>
      )}
      {notes && (
        <p className="whitespace-pre-line">
          <span className="font-medium">Giải thích:</span> {notes}
        </p>
      )}
    </div>
  );
}

function Choice({
  question,
  value,
  correct,
  meanings,
  onChange,
}: {
  question: UnitQuestion;
  value: string;
  correct?: string;
  // Nghĩa của từng đáp án, nộp bài xong mới có
  meanings: string[];
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset disabled={!!correct} className="min-w-0">
      <legend className="mb-2 break-words">
        <span className="font-bold">{question.label}.</span>{" "}
        <MarkedText text={question.text} />
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {question.options.map((option, index) => {
          const letter = optionLetter(index);
          const picked = value === letter;
          const color =
            correct === letter
              ? "border-accent-dark bg-accent/40"
              : correct && picked
                ? "border-red-600 bg-red-50"
                : picked
                  ? "border-accent-dark bg-accent-dark/10"
                  : "border-accent-dark/20";
          return (
            <label
              key={letter}
              className={`flex min-w-0 cursor-pointer gap-2 rounded-xl border px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-accent-dark ${color}`}
            >
              <input
                type="radio"
                name={name}
                checked={picked}
                onChange={() => onChange(letter)}
                className="sr-only"
              />
              <span className="font-bold">{letter}.</span>
              <span className="min-w-0">
                <MarkedText text={option} />
                {meanings[index] && (
                  <span className="block text-sm text-foreground/70">
                    {meanings[index]}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Fill({
  question,
  value,
  disabled,
  onChange,
}: {
  question: UnitQuestion;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  // Có đúng một chỗ trống thì ô điền nằm ngay trong câu
  const parts = question.text.split(blankPattern);
  const [before, after] =
    parts.length === 2 ? parts : [`${question.text} `, ""];
  return (
    <label className="block break-words leading-loose" lang="en">
      <span className="font-bold">{question.label}.</span> {before}
      <input
        {...plainInput}
        value={value}
        disabled={disabled}
        aria-label={`Câu ${question.label}`}
        onChange={(event) => onChange(event.target.value)}
        className="mx-1 w-24 rounded-lg border border-accent-dark/30 bg-card px-2 py-1 text-center text-base outline-none focus:border-accent-dark"
      />
      {after}
    </label>
  );
}

function FixSentence({
  question,
  value,
  correct,
  onChange,
}: {
  question: UnitQuestion;
  value: Fix;
  correct?: UnitKey;
  onChange: (value: Fix) => void;
}) {
  return (
    <div>
      <p lang="en" className="flex flex-wrap items-center gap-y-1">
        <span className="mr-1 font-bold">{question.label}.</span>
        {splitWords(question.text).map((word, index) => {
          const picked = value.word === index;
          const color = correct?.wrong?.includes(index)
            ? "bg-accent/40 underline decoration-2 underline-offset-4"
            : picked
              ? correct
                ? "bg-red-50 text-red-600"
                : "bg-accent-dark text-white"
              : "hover:bg-accent/40";
          return (
            <button
              key={index}
              type="button"
              disabled={!!correct}
              aria-pressed={picked}
              onClick={() =>
                onChange({ ...value, word: picked ? null : index })
              }
              className={`rounded-lg px-1.5 py-1 ${color}`}
            >
              {word}
            </button>
          );
        })}
      </p>
      <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        Sửa thành
        <input
          {...plainInput}
          lang="en"
          value={value.fix}
          disabled={!!correct}
          onChange={(event) => onChange({ ...value, fix: event.target.value })}
          className={`${inputClass} w-full sm:w-56`}
        />
      </label>
    </div>
  );
}
