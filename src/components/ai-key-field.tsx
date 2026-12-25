"use client";

import { useState } from "react";
import Field, { inputClass } from "@/components/field";
import { readDocx } from "@/lib/read-docx";

// Đọc file Word ngay trên máy giáo viên rồi điền vào ô, file không được tải lên
export default function AiKeyField({
  defaultValue = "",
}: {
  defaultValue?: string;
}) {
  const [text, setText] = useState(defaultValue);
  const [error, setError] = useState<string>();

  async function read(file: File | undefined) {
    setError(undefined);
    if (!file) return;
    try {
      setText(await readDocx(await file.arrayBuffer()));
    } catch {
      setError("Không đọc được file này. Cần file Word đuôi .docx.");
    }
  }

  return (
    <>
      <Field label="Chọn file đáp án (.docx)">
        <input
          type="file"
          accept=".docx"
          onChange={(event) => read(event.target.files?.[0])}
          className="min-w-0 rounded-xl border border-accent-dark/20 px-4 py-2 font-normal"
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <Field label="Hoặc dán đáp án vào đây">
        <textarea
          name="content"
          rows={7}
          maxLength={60000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={inputClass}
        />
      </Field>
      <p className="text-sm text-foreground/70">
        Học sinh không xem được đáp án này.
      </p>
    </>
  );
}
