"use client";

import { useRef } from "react";
import { inputClass } from "@/components/field";
import WorksheetText from "@/components/worksheet-text";
import type { SheetInput } from "@/lib/worksheet";

// Ô trả lời của một câu, dùng cho học sinh làm bài và cho giáo viên sửa đáp án
export default function SlotInput({
  input,
  name,
  label,
  value,
  onChange,
  placeholder,
}: {
  input: SheetInput;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const lastClick = useRef({ time: 0, before: "" });

  // Nhấn đúp vào một lựa chọn là để tra từ, nên giữ đáp án em đã chọn trước đó
  function handleOptionClick(event: React.MouseEvent) {
    if (event.target instanceof HTMLInputElement) return;
    const { time, before } = lastClick.current;
    if (event.timeStamp - time < 400 && before) {
      event.preventDefault();
      onChange(before);
    } else lastClick.current = { time: event.timeStamp, before: value };
  }

  if (input.kind === "choice") {
    const options = input.options ?? [];
    const isList = options.some((option) => option.text !== undefined);
    // Lựa chọn ngắn thì xếp hai cột cho đỡ dài trang
    const isShort = options.every(({ text = "" }) => text.length <= 30);
    return (
      <span
        role="radiogroup"
        aria-label={label}
        className={
          isList
            ? `grid gap-2 ${isShort ? "@lg:grid-cols-2" : ""}`
            : "mx-1 inline-flex flex-wrap gap-1 align-middle"
        }
      >
        {options.map((option) => (
          <label
            key={option.value}
            onClick={isList ? handleOptionClick : undefined}
            className={`cursor-pointer border leading-6 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent-dark ${
              isList
                ? "flex gap-2 rounded-xl px-3 py-2"
                : "rounded-full px-3 py-1"
            } ${
              value === option.value
                ? "border-accent-dark bg-accent/40"
                : "border-accent-dark/20 bg-card hover:bg-accent/20"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {isList ? (
              <>
                <span className="font-bold text-accent-dark">
                  {option.value}.
                </span>
                <span className="min-w-0 break-words">
                  <WorksheetText text={option.text ?? ""} />
                </span>
              </>
            ) : (
              option.value
            )}
          </label>
        ))}
      </span>
    );
  }

  const shared = {
    "aria-label": label,
    value,
    placeholder,
    autoComplete: "off",
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
  };
  if (input.kind !== "text") {
    return (
      <textarea
        {...shared}
        rows={input.kind === "essay" ? 8 : 2}
        maxLength={input.kind === "essay" ? 5000 : 1000}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} block w-full leading-6`}
      />
    );
  }
  return (
    <input
      {...shared}
      type="text"
      maxLength={1000}
      onChange={(event) => onChange(event.target.value)}
      // Bấm Enter trong một ô không được nộp luôn cả bài
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
      style={{ width: `${Math.min(28, Math.max(9, value.length + 3))}ch` }}
      className="mx-1 max-w-full rounded-lg border border-accent-dark/40 bg-card px-2 py-0.5 text-base leading-6 outline-none focus:border-accent-dark"
    />
  );
}
