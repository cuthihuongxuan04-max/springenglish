"use client";

import { useRef, useState } from "react";
import Field, { inputClass } from "@/components/field";
import { ipaMarks, ipaSounds } from "@/lib/ipa";

export default function IpaTextarea({
  label,
  name,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue: string;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  // Chưa bấm vào ô lần nào thì chèn vào cuối, không phải đầu ô
  const visited = useRef(false);
  const [keyboard, setKeyboard] = useState(false);

  function insert(symbol: string) {
    const box = textarea.current!;
    const start = visited.current ? box.selectionStart : box.value.length;
    const end = visited.current ? box.selectionEnd : box.value.length;
    if (box.value.length - (end - start) + symbol.length > box.maxLength) return;
    visited.current = true;
    box.setRangeText(symbol, start, end, "end");
    box.focus();
  }

  function symbolButton(symbol: string, description: string) {
    return (
      <button
        key={symbol}
        type="button"
        aria-label={description}
        title={description}
        // Giữ con trỏ trong ô nhận xét khi bấm ký tự
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => insert(symbol)}
        className="h-10 min-w-10 rounded-lg border border-accent-dark/20 bg-card px-2 font-ipa text-base hover:bg-accent-dark/10"
      >
        {symbol}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label={label}>
        <textarea
          ref={textarea}
          name={name}
          rows={2}
          maxLength={5000}
          defaultValue={defaultValue}
          onFocus={() => {
            visited.current = true;
          }}
          className={inputClass}
        />
      </Field>
      <button
        type="button"
        aria-expanded={keyboard}
        onClick={() => setKeyboard(!keyboard)}
        className="self-start text-sm font-medium text-accent-dark"
      >
        {keyboard ? "Ẩn bảng âm IPA" : "Chèn âm IPA"}
      </button>
      {keyboard && (<div className="flex flex-col gap-3 rounded-2xl bg-background px-3 py-3">
        {ipaSounds.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <p className="mb-1 text-sm text-foreground/70">{group.label}</p>
            <div className="flex flex-wrap gap-1">
              {group.symbols.map((symbol) =>
                symbolButton(symbol, `Chèn âm ${symbol}`)
              )}
            </div>
          </div>
        ))}
        <div role="group" aria-label="Dấu phiên âm">
          <p className="mb-1 text-sm text-foreground/70">Dấu phiên âm</p>
          <div className="flex flex-wrap gap-1">
            {ipaMarks.map((mark) => symbolButton(mark.symbol, mark.name))}
          </div>
        </div>
      </div>)}
    </div>
  );
}
