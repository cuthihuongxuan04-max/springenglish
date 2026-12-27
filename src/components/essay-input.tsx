"use client";

import { useState } from "react";
import { inputClass } from "@/components/field";
import { countWords } from "@/lib/essay";

// Ô viết bài dài, đếm số từ ngay bên dưới
export default function EssayInput({
  defaultValue = "",
}: {
  defaultValue?: string;
}) {
  const [words, setWords] = useState(() => countWords(defaultValue));
  return (
    <>
      <textarea
        name="content"
        rows={14}
        maxLength={10000}
        spellCheck={false}
        defaultValue={defaultValue}
        onInput={(event) => setWords(countWords(event.currentTarget.value))}
        className={`${inputClass} leading-7`}
      />
      <span className="text-accent-dark">{words} từ</span>
    </>
  );
}
