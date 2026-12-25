"use client";

import { useEffect, useRef, useState } from "react";
import Field from "@/components/field";
import WorksheetPreview from "@/components/worksheet-preview";
import type { KeyItem } from "@/lib/answer-key";
import { blocksToText, readDocxBlocks, type DocBlock } from "@/lib/read-docx";
import {
  buildWorksheet,
  MAX_SHEET_QUESTIONS,
  type Sheet,
  type Worksheet,
} from "@/lib/worksheet";

const fileClass =
  "min-w-0 rounded-xl border border-accent-dark/20 px-4 py-2 font-normal";

// Giáo viên chọn file Word, web đổi thành bài làm trên web rồi hiện ra để kiểm tra đáp án.
// File được đọc ngay trên máy giáo viên, không tải lên nên học sinh không lấy được đáp án.
export default function WorksheetField({
  initial = null,
  answersOnly = false,
}: {
  initial?: { sheet: Sheet; key: KeyItem[] } | null;
  // Đã có học sinh nộp thì chỉ sửa được đáp án
  answersOnly?: boolean;
}) {
  const [files, setFiles] = useState<{ sheet?: DocBlock[]; key?: DocBlock[] }>(
    {},
  );
  const [worksheet, setWorksheet] = useState<Worksheet | null>(
    initial && { ...initial, hasPictures: false },
  );
  // Đổi file thì phần xem trước làm lại từ đầu
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string>();
  const root = useRef<HTMLDivElement>(null);

  // Giao bài xong form được xóa trắng thì bài xem trước cũng phải xóa theo
  useEffect(() => {
    if (initial) return;
    const form = root.current?.closest("form");
    const reset = () => {
      setFiles({});
      setWorksheet(null);
      setError(undefined);
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [initial]);

  function show(next: Worksheet | null) {
    setWorksheet(next);
    setVersion((old) => old + 1);
  }

  async function read(part: "sheet" | "key", file: File | undefined) {
    setError(undefined);
    let blocks: DocBlock[] | undefined;
    if (file) {
      try {
        blocks = await readDocxBlocks(await file.arrayBuffer());
      } catch {
        setError(`Không đọc được "${file.name}". Cần file Word đuôi .docx.`);
        return;
      }
    }
    const next = { ...files, [part]: blocks };
    setFiles(next);
    if (!next.sheet) {
      if (part === "sheet") show(null);
      return;
    }
    const built = buildWorksheet(next.sheet, next.key);
    if (built.key.length === 0) {
      setError(
        "Web không tìm thấy câu nào để điền. Đề cần có số câu, và chỗ trống ____ hoặc đáp án A, B, C, D.",
      );
      show(null);
    } else if (built.key.length > MAX_SHEET_QUESTIONS) {
      setError(`Bài có tối đa ${MAX_SHEET_QUESTIONS} câu.`);
      show(null);
    } else show(built);
  }

  return (
    <div ref={root} className="flex flex-col gap-4">
      {/* Đề có nhiều bài nghe, bài đọc thì audio gắn với từng bài nên không đổi file ở đây */}
      {!answersOnly && !initial?.sheet.exercises && (
        <div className="flex flex-col gap-4 sm:flex-row">
          <Field label={initial ? "Đổi file đề (.docx)" : "File đề (.docx)"}>
            <input
              type="file"
              accept=".docx"
              onChange={(event) => read("sheet", event.target.files?.[0])}
              className={fileClass}
            />
          </Field>
          <Field label="File đáp án (.docx), nếu đề chưa có">
            <input
              type="file"
              accept=".docx"
              onChange={(event) => read("key", event.target.files?.[0])}
              className={fileClass}
            />
          </Field>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {worksheet && !initial && files.key && (
        // AI đọc thêm phần giải thích trong file đáp án khi soạn lời giải
        <input type="hidden" name="keyNotes" value={blocksToText(files.key)} />
      )}
      {worksheet && (
        <WorksheetPreview
          key={version}
          initial={worksheet}
          answersOnly={answersOnly}
        />
      )}
    </div>
  );
}
