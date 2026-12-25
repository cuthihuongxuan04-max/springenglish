"use client";

import { useState } from "react";
import Field, { inputClass } from "@/components/field";
import { cleanScript } from "@/lib/guide";
import { readDocx } from "@/lib/read-docx";

// Script bài nghe: đọc file Word ngay trên máy giáo viên, hoặc dán vào
export default function ScriptInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (script: string) => void;
}) {
  const [error, setError] = useState<string>();

  async function read(file: File | undefined) {
    setError(undefined);
    if (!file) return;
    try {
      onChange(cleanScript(await readDocx(await file.arrayBuffer())));
    } catch {
      setError(`Không đọc được "${file.name}". Cần file Word đuôi .docx.`);
    }
  }

  return (
    <>
      <Field label={label}>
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
      <Field label="Hoặc dán script vào đây">
        <textarea
          name="script"
          rows={5}
          maxLength={50000}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        />
      </Field>
    </>
  );
}
