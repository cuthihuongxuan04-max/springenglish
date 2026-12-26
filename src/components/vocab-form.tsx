"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveVocabSet } from "@/app/teacher/vocabulary/actions";
import Field, { inputClass } from "@/components/field";
import type { FormState } from "@/components/single-field-form";
import WordList from "@/components/word-list";
import {
  formatVocab,
  readVocab,
  type VocabSet,
  type VocabWord,
} from "@/lib/vocab";

// Dán danh sách từ, xem lại các thẻ rồi mới giao
export default function VocabForm({
  classId,
  set,
}: {
  classId: string;
  set?: VocabSet;
}) {
  const [title, setTitle] = useState(set?.title ?? "");
  const [text, setText] = useState(set ? formatVocab(set.words) : "");
  const [preview, setPreview] = useState<{
    words: VocabWord[];
    problems: string[];
  }>();
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setState({});
    startTransition(async () => {
      try {
        const read = await readVocab(text);
        if (!preview || read.problems.length > 0 || read.words.length === 0) {
          setPreview(read);
          return;
        }
        const result = await saveVocabSet({
          id: set?.id ?? null,
          classId,
          title,
          words: read.words,
        });
        setState(result);
        if (result.error) return;
        setPreview(undefined);
        if (!set) {
          setTitle("");
          setText("");
        }
      } catch {
        setState({ error: "Có lỗi xảy ra, vui lòng thử lại." });
      }
    });
  }

  const ready =
    preview && preview.problems.length === 0 && preview.words.length > 0;
  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field label="Tên bộ từ">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
          autoComplete="off"
          placeholder="Unit 1: Family"
          className={inputClass}
        />
      </Field>
      <Field label="Danh sách từ, mỗi từ một dòng. Chép cả bảng từ Word hoặc Excel cũng được. Thiếu nghĩa hay phiên âm thì web tự điền nếu có trong từ điển.">
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPreview(undefined);
          }}
          required
          rows={8}
          placeholder={"polite: lịch sự\nfall behind: tụt lại"}
          className={`${inputClass} font-ipa`}
        />
      </Field>
      {preview && (
        <div className="flex flex-col gap-3">
          {preview.problems.length > 0 && (
            <ul role="alert" className="text-sm text-red-600">
              {preview.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          {preview.words.length > 0 && (
            <>
              <p className="text-sm font-medium">
                Xem lại {preview.words.length} từ
              </p>
              <WordList words={preview.words} />
            </>
          )}
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60 sm:self-start"
      >
        {pending
          ? "Đang xử lý..."
          : !ready
            ? "Xem trước"
            : set
              ? "Lưu"
              : "Giao cho lớp"}
      </button>
      <p aria-live="polite" className="text-sm empty:-mt-4">
        {state.error && <span className="text-red-600">{state.error}</span>}
        {state.success && (
          <span className="text-accent-dark">{state.success}</span>
        )}
      </p>
    </form>
  );
}
