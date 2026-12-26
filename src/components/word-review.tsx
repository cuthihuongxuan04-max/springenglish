"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { VocabWord } from "@/lib/vocab";

type Result = VocabWord & { known: boolean };

async function save({ word, ipa, meaning, known }: Result) {
  try {
    const { error } = await createClient().rpc("review_word", {
      p_word: word,
      p_ipa: ipa,
      p_meaning: meaning,
      p_known: known,
    });
    return !error;
  } catch {
    return false;
  }
}

// Ghi lại từ nào em nhớ. Mỗi từ chỉ tính lần trả lời đầu tiên của lượt này.
export function useWordReview() {
  const [results, setResults] = useState<Result[]>([]);
  const [failed, setFailed] = useState<Result[]>([]);
  const [saving, setSaving] = useState(false);

  async function record(card: VocabWord, known: boolean) {
    if (results.some(({ word }) => word === card.word)) return;
    const result = { ...card, known };
    setResults([...results, result]);
    if (!(await save(result))) setFailed((before) => [...before, result]);
  }

  async function retry() {
    setSaving(true);
    const saved = await Promise.all(failed.map(save));
    setFailed(failed.filter((_, index) => !saved[index]));
    setSaving(false);
  }

  const notice = failed.length > 0 && (
    <p role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-red-600">
        Mất mạng, {failed.length} từ chưa lưu được.
      </span>
      <button
        type="button"
        onClick={retry}
        disabled={saving}
        className="rounded-full border border-accent-dark/30 px-4 py-2 font-medium text-accent-dark disabled:opacity-60"
      >
        {saving ? "Đang lưu..." : "Lưu lại"}
      </button>
    </p>
  );

  return { results, record, notice };
}

export type ModeProps = {
  words: VocabWord[];
  backHref: string;
  // Học lại một lượt mới với các từ này
  onRestart: (words: VocabWord[]) => void;
};

export function Finish({
  results,
  notice,
  words,
  backHref,
  onRestart,
}: ModeProps & Pick<ReturnType<typeof useWordReview>, "results" | "notice">) {
  const missed = results.filter(({ known }) => !known);
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl bg-background px-5 py-10 text-center">
      <p className="text-xl font-semibold text-accent-dark">
        Đúng {results.length - missed.length}/{results.length} từ
      </p>
      {missed.length > 0 && <p>Mai em ôn lại {missed.length} từ chưa nhớ</p>}
      {notice}
      <div className="flex flex-wrap justify-center gap-3 text-sm font-medium">
        {missed.length > 0 && missed.length < words.length && (
          <button
            type="button"
            onClick={() => onRestart(missed)}
            className="rounded-full border border-accent-dark/30 px-5 py-3 text-accent-dark"
          >
            Học {missed.length} từ chưa nhớ
          </button>
        )}
        <button
          type="button"
          onClick={() => onRestart(words)}
          className="rounded-full border border-accent-dark/30 px-5 py-3 text-accent-dark"
        >
          Học lại
        </button>
        <Link
          href={backHref}
          className="rounded-full bg-accent-dark px-5 py-3 text-white"
        >
          Về phần Từ vựng
        </Link>
      </div>
    </div>
  );
}

export function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="flex items-center gap-3 text-sm text-foreground/70">
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-background">
        <span
          className="block h-full rounded-full bg-accent-dark transition-[width]"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </span>
      {done}/{total}
    </div>
  );
}
