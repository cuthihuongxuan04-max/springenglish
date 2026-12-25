"use client";

import { useState } from "react";
import Field, { inputClass } from "@/components/field";
import WorksheetPreview from "@/components/worksheet-preview";
import { readDocxBlocks, type DocBlock } from "@/lib/read-docx";
import {
  readHomeworkFile,
  UnclearFile,
  type ExerciseCounts,
  type HomeworkFile,
} from "@/lib/split-homework";
import { MAX_SHEET_QUESTIONS } from "@/lib/worksheet";

const MAX_EXERCISES = 5;
const fileClass =
  "min-w-0 rounded-xl border border-accent-dark/20 px-4 py-2 font-normal";
const kinds = { listening: "Số bài nghe", reading: "Số bài đọc" } as const;
type Kind = keyof typeof kinds;

// Bài nghe, bài đọc: giáo viên chọn số bài rồi gửi một file Word có đủ đề, transcript, đáp án.
// Web tự tách từng bài, mỗi bài nghe có một ô audio riêng. File Word được đọc ngay trên máy
// giáo viên, không tải lên nên học sinh không lấy được đáp án.
export default function HomeworkFileField({ skill }: { skill: string }) {
  const [counts, setCounts] = useState<ExerciseCounts>({
    listening: skill === "reading" ? 0 : 1,
    reading: skill === "listening" ? 0 : 1,
  });
  const [files, setFiles] = useState<{ main?: DocBlock[]; key?: DocBlock[] }>(
    {},
  );
  const [result, setResult] = useState<HomeworkFile>();
  const [scripts, setScripts] = useState<string[]>([]);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string>();

  function show(next: typeof files, wanted: ExerciseCounts) {
    setError(undefined);
    setVersion((old) => old + 1);
    setResult(undefined);
    setScripts([]);
    if (!next.main) return;
    try {
      const read = readHomeworkFile(next.main, wanted, next.key);
      if (read.worksheet.key.length > MAX_SHEET_QUESTIONS) {
        setError(`Bài có tối đa ${MAX_SHEET_QUESTIONS} câu.`);
        return;
      }
      setResult(read);
      setScripts(read.scripts.map(({ text }) => text));
    } catch (problem) {
      if (!(problem instanceof UnclearFile)) throw problem;
      setError(problem.message);
    }
  }

  async function read(part: "main" | "key", file: File | undefined) {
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
    show(next, counts);
  }

  const shown = (Object.keys(kinds) as Kind[]).filter(
    (kind) => skill === "mixed" || skill === kind,
  );
  const audioNames = Array.from({ length: counts.listening }, (_, index) =>
    counts.listening === 1 ? "bài nghe" : `bài nghe ${index + 1}`,
  );
  const missingKey = result?.worksheet.key.some(
    ({ accepted }) => accepted.length === 0,
  );
  const several = counts.listening + counts.reading > 1;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        {shown.map((kind) => (
          <Field key={kind} label={kinds[kind]}>
            <select
              value={counts[kind]}
              onChange={(event) => {
                const next = { ...counts, [kind]: Number(event.target.value) };
                setCounts(next);
                show(files, next);
              }}
              className={inputClass}
            >
              {Array.from({ length: MAX_EXERCISES }, (_, index) => (
                <option key={index} value={index + 1}>
                  {index + 1}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>
      <Field
        label={
          counts.listening > 0
            ? "Một file Word có đủ đề, transcript và đáp án (.docx)"
            : "Một file Word có đủ đề và đáp án (.docx)"
        }
      >
        <input
          type="file"
          accept=".docx"
          onChange={(event) => read("main", event.target.files?.[0])}
          className={fileClass}
        />
      </Field>
      {several && !result && !error && (
        <p className="-mt-2 text-sm text-foreground/70">
          Trong file, trên đầu mỗi bài ghi một dòng như LISTENING 1, READING 1.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {audioNames.map((name) => (
        <Field key={name} label={`Audio ${name}`}>
          <input
            type="file"
            name="audio"
            accept=".mp3,.m4a,.aac,.wav"
            className={fileClass}
          />
        </Field>
      ))}
      {result && (missingKey || files.key) && (
        <Field label="Một số câu chưa có đáp án. Nếu đáp án ở file riêng, chọn ở đây (.docx)">
          <input
            type="file"
            accept=".docx"
            onChange={(event) => read("key", event.target.files?.[0])}
            className={fileClass}
          />
        </Field>
      )}
      {result?.scripts.map(({ title, text }, index) => {
        const name = title.toLowerCase();
        return (
          <details
            key={`${version}-${index}`}
            open={!text}
            className="rounded-2xl border border-accent-dark/20 px-4 py-3"
          >
            <summary className="cursor-pointer text-sm font-medium text-accent-dark">
              Transcript {name}
              {!text && (
                <span className="text-red-600"> (chưa thấy trong file)</span>
              )}
            </summary>
            <div className="mt-3 flex flex-col gap-2">
              {!text && (
                <p className="text-sm text-red-600">
                  Bạn xem đề bên dưới có lẫn transcript không. Nếu có, ghi dòng
                  TRANSCRIPT ngay trên phần đó trong file Word rồi chọn lại
                  file. Nếu không, dán transcript vào đây.
                </p>
              )}
              <textarea
                name="script"
                aria-label={`Transcript ${name}`}
                rows={8}
                maxLength={50000}
                value={scripts[index] ?? ""}
                onChange={(event) =>
                  setScripts(
                    scripts.map((script, i) =>
                      i === index ? event.target.value : script,
                    ),
                  )
                }
                className={inputClass}
              />
            </div>
          </details>
        );
      })}
      {result && (
        <>
          <input type="hidden" name="keyNotes" value={result.notes} />
          <WorksheetPreview key={version} initial={result.worksheet} />
        </>
      )}
    </div>
  );
}
