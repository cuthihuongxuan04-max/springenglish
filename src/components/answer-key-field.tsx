"use client";

import { useEffect, useRef, useState } from "react";
import Field, { inputClass } from "@/components/field";
import { parseAnswerKey } from "@/lib/answer-key";

export default function AnswerKeyField({
  label,
  defaultValue = "",
}: {
  label: string;
  defaultValue?: string;
}) {
  const [text, setText] = useState(defaultValue);
  const input = useRef<HTMLTextAreaElement>(null);

  // Giao bài xong form được xóa trắng, dòng tóm tắt bên dưới cũng phải xóa theo
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => setText(defaultValue);
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue]);

  const { items, error } = parseAnswerKey(text);
  const open = items.filter((item) => item.accepted.length === 0).length;
  const sections = new Set(items.map((item) => item.section)).size;

  return (
    <div className="flex flex-col gap-2">
      <Field label={label}>
        <textarea
          ref={input}
          name="key"
          rows={7}
          maxLength={50000}
          defaultValue={defaultValue}
          onChange={(event) => setText(event.target.value)}
          placeholder={"Bài 1\n1A 2C 3B\nBài 2\n1. went\n2. has gone / 's gone\n3. nghĩa"}
          className={inputClass}
        />
      </Field>
      <p className="text-sm text-foreground/70">
        Mỗi câu một dòng, trắc nghiệm viết liền được. Nhiều đáp án đúng thì cách
        nhau bằng dấu /. Câu tra nghĩa ghi chữ &quot;nghĩa&quot;, nhiều câu liền
        nhau ghi &quot;11-20 nghĩa&quot;.
      </p>
      <p aria-live="polite" className="text-sm empty:hidden">
        {error ? (
          <span className="text-red-600">{error}</span>
        ) : (
          items.length > 0 && (
            <span className="text-accent-dark">
              Phiếu có {items.length} câu
              {sections > 1 && `, ${sections} phần`}: {items.length - open} câu
              tự chấm, {open} câu tra nghĩa.
            </span>
          )
        )}
      </p>
    </div>
  );
}
