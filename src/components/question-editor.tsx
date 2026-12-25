"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteLesson, saveLesson } from "@/app/teacher/lessons/actions";
import Field, { inputClass } from "@/components/field";
import QuestionCard from "@/components/question-card";
import { toInputTime } from "@/lib/dates";
import {
  questionParts,
  type Question,
  type QuestionPart,
} from "@/lib/speaking";
import { removeFiles, uploadFiles, UploadError } from "@/lib/upload-homework";

// Tranh mới chọn nằm ở `file`, chỉ tải lên khi bấm lưu
type Row = Question & { key: string; file?: File; previewUrl?: string };

const partNames = Object.keys(questionParts) as QuestionPart[];
const placeholders: Record<QuestionPart, string> = {
  ielts1: "Do you work or are you a student?\nWhat do you like about your hometown?",
  ielts2:
    "Describe a trip you enjoyed.\nYou should say:\nwhere you went\nwho you went with\nand explain why you enjoyed it.",
  ielts3: "Why do people like travelling?\nHow has tourism changed in your country?",
  picture: "Describe what you can see in the picture.",
};

const asStored = (path: string) => ({ path, name: "" });

export default function QuestionEditor({
  classId,
  lesson,
  pictureUrls = {},
  hasRecordings = false,
}: {
  classId: string;
  lesson?: {
    id: string;
    title: string;
    dueAt: string;
    questions: Question[];
  };
  pictureUrls?: Record<string, string>;
  hasRecordings?: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [due, setDue] = useState(lesson ? toInputTime(lesson.dueAt) : "");
  const [rows, setRows] = useState<Row[]>(
    (lesson?.questions ?? []).map((item, index) => ({
      ...item,
      key: `${index}`,
    }))
  );
  const [part, setPart] = useState<QuestionPart>("ielts1");
  const [text, setText] = useState("");
  const [picture, setPicture] = useState<File>();
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();
  const manyLines = part === "ielts1" || part === "ielts3";

  function addQuestions() {
    const content = text.trim() || (part === "picture" ? placeholders[part] : "");
    const texts = manyLines
      ? content.split("\n").map((line) => line.trim()).filter(Boolean)
      : [content].filter(Boolean);
    if (texts.length === 0) {
      setMessage({ error: "Bạn chưa nhập câu hỏi." });
      return;
    }
    if (texts.some((item) => item.length > 1000)) {
      setMessage({ error: "Mỗi câu hỏi tối đa 1000 ký tự." });
      return;
    }
    if (part === "picture" && !picture) {
      setMessage({ error: "Bạn chưa chọn tranh." });
      return;
    }
    const file = part === "picture" ? picture : undefined;
    setRows([
      ...rows,
      ...texts.map((item) => ({
        key: crypto.randomUUID(),
        part,
        text: item,
        file,
        previewUrl: file && URL.createObjectURL(file),
      })),
    ]);
    setMessage({});
    setText("");
    setPicture(undefined);
  }

  function removeRow(row: Row) {
    if (row.previewUrl) URL.revokeObjectURL(row.previewUrl);
    setRows(rows.filter((item) => item.key !== row.key));
  }

  function save() {
    if (rows.length === 0) {
      setMessage({ error: "Bài chưa có câu hỏi nào." });
      return;
    }
    setMessage({});
    startTransition(async () => {
      const uploaded: string[] = [];
      try {
        const ready: Row[] = [];
        for (const row of rows) {
          if (!row.file) {
            ready.push(row);
            continue;
          }
          const [file] = await uploadFiles([row.file], `${classId}/assignment`);
          uploaded.push(file.path);
          ready.push({ ...row, image: file.path, file: undefined });
        }
        const result = await saveLesson({
          lessonId: lesson?.id ?? null,
          classId,
          title,
          due,
          video: null,
          sentences: ready.map((row) => ({
            part: row.part,
            text: row.text.trim(),
            ...(row.image ? { image: row.image } : {}),
          })),
        });
        if (result.error) {
          await removeFiles(uploaded.map(asStored));
          setMessage({ error: result.error });
          return;
        }
        if (!lesson) {
          router.push(`/teacher/lessons/${result.id}?email=${result.email}`);
          return;
        }
        const kept = new Set(ready.map((row) => row.image));
        await removeFiles(
          lesson.questions
            .flatMap((item) => item.image ?? [])
            .filter((path) => !kept.has(path))
            .map(asStored)
        );
        setRows(ready);
        setMessage({ success: "Đã lưu bài." });
      } catch (error) {
        // Không xóa tranh ở đây: mất mạng giữa chừng thì bài có thể đã được lưu
        setMessage({
          error:
            error instanceof UploadError
              ? error.message
              : "Có lỗi xảy ra, vui lòng thử lại.",
        });
      }
    });
  }

  function remove() {
    if (!window.confirm("Xóa bài này? Không khôi phục lại được.")) return;
    startTransition(async () => {
      const result = await deleteLesson(lesson!.id);
      if (result.error) {
        setMessage({ error: result.error });
        return;
      }
      await removeFiles(
        lesson!.questions.flatMap((item) => item.image ?? []).map(asStored)
      );
      router.push(`/teacher/lessons?class=${classId}`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="Tên bài">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      <Field label="Hạn nộp">
        <input
          type="datetime-local"
          value={due}
          onChange={(event) => setDue(event.target.value)}
          className={inputClass}
        />
      </Field>

      {!hasRecordings && (
        <div className="flex flex-col gap-3 rounded-2xl bg-background px-4 py-4">
          <Field label="Dạng câu hỏi">
            <select
              value={part}
              onChange={(event) => {
                setPart(event.target.value as QuestionPart);
                setPicture(undefined);
              }}
              className={inputClass}
            >
              {partNames.map((name) => (
                <option key={name} value={name}>
                  {questionParts[name].label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={
              manyLines
                ? "Câu hỏi (mỗi dòng một câu)"
                : part === "picture"
                  ? "Yêu cầu (để trống thì dùng câu mẫu)"
                  : "Cả đề trong một ô"
            }
          >
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={5}
              lang="en"
              placeholder={placeholders[part]}
              className={inputClass}
            />
          </Field>
          {part === "picture" && (
            <Field label="Tranh">
              <input
                key={rows.length}
                type="file"
                accept="image/*"
                onChange={(event) => setPicture(event.target.files?.[0])}
                className="min-w-0 text-sm font-normal"
              />
            </Field>
          )}
          <button
            type="button"
            onClick={addQuestions}
            className="rounded-full border border-accent-dark/30 px-5 py-3 text-sm font-medium text-accent-dark sm:self-start"
          >
            Thêm vào bài
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <div>
          <h2 className="mb-1 font-medium">Các câu hỏi ({rows.length})</h2>
          <ol className="flex flex-col divide-y divide-accent-dark/10">
            {rows.map((row, index) => (
              <li key={row.key} className="flex flex-col gap-2 py-3">
                <label
                  htmlFor={`question-${row.key}`}
                  className="text-sm text-foreground/70"
                >
                  <span lang="en">Question {index + 1}.</span>{" "}
                  {questionParts[row.part].label}
                </label>
                <textarea
                  id={`question-${row.key}`}
                  lang="en"
                  rows={row.part === "ielts2" ? 5 : 2}
                  maxLength={1000}
                  value={row.text}
                  onChange={(event) =>
                    setRows(
                      rows.map((item) =>
                        item.key === row.key
                          ? { ...item, text: event.target.value }
                          : item
                      )
                    )
                  }
                  className={inputClass}
                />
                {row.part === "picture" && (
                  <QuestionCard
                    question={{ ...row, text: "", image: "tranh" }}
                    pictureUrl={
                      row.previewUrl ?? (row.image && pictureUrls[row.image])
                    }
                  />
                )}
                {!hasRecordings && (
                  <button
                    type="button"
                    onClick={() => removeRow(row)}
                    className="self-start py-1 text-sm font-medium text-red-600"
                  >
                    Bỏ câu
                  </button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={pending}
          onClick={save}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Đang xử lý..." : lesson ? "Lưu thay đổi" : "Giao bài"}
        </button>
        {lesson && !hasRecordings && (
          <button
            type="button"
            disabled={pending}
            onClick={remove}
            className="text-sm font-medium text-red-600 disabled:opacity-60"
          >
            Xóa bài
          </button>
        )}
      </div>
      <p aria-live="polite" className="text-sm empty:hidden">
        {message.error && <span className="text-red-600">{message.error}</span>}
        {message.success && (
          <span className="text-accent-dark">{message.success}</span>
        )}
      </p>
    </div>
  );
}
