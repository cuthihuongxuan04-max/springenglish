"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveNotes, suggestIdeas } from "@/app/student/speaking/actions";
import { inputClass } from "@/components/field";
import { MAX_NOTES } from "@/lib/speaking";
import type { IdeaGroup } from "@/lib/speaking-ideas";

const SAVE_AFTER_MS = 1500;

// Tự lưu nháp khi em ngừng gõ. Lần lưu sau chờ lần trước xong để không ghi đè ngược.
function useAutosave(
  initial: string,
  save: (value: string) => Promise<{ error?: string }>
) {
  const [status, setStatus] = useState<"saved" | "failed">();
  const latest = useRef(initial);
  const stored = useRef(initial);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function flush() {
    clearTimeout(timer.current);
    if (busy.current) return;
    busy.current = true;
    try {
      while (latest.current !== stored.current) {
        const value = latest.current;
        const { error } = await save(value);
        if (error) throw new Error(error);
        stored.current = value;
        setStatus("saved");
      }
    } catch {
      setStatus("failed");
    } finally {
      busy.current = false;
    }
  }

  function change(value: string) {
    latest.current = value;
    setStatus(undefined);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  }

  // Rời trang khi chưa kịp lưu
  const leave = useRef(flush);
  useEffect(() => {
    leave.current = flush;
  });
  useEffect(() => () => void leave.current(), []);

  return { status, change, flush };
}

// Ô nháp ý tưởng của học sinh. Giáo viên xem được ở trang bài luyện nói.
export default function IdeaNotes({
  lessonId,
  index,
  savedNotes,
  aiIdeas,
}: {
  lessonId: string;
  index: number;
  savedNotes: string;
  aiIdeas: boolean;
}) {
  const notes = useRef<HTMLTextAreaElement>(null);
  const [groups, setGroups] = useState<IdeaGroup[]>();
  // Nút đang chờ AI trả lời
  const [waiting, setWaiting] = useState<"new" | "notes">();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const autosave = useAutosave(savedNotes, (value) =>
    saveNotes(lessonId, index, value)
  );

  function askAi(kind: "new" | "notes") {
    const draft = kind === "notes" ? notes.current!.value.trim() : undefined;
    if (draft === "") {
      setError("Em viết vài ý vào ô nháp trước nhé, tiếng Việt cũng được.");
      notes.current!.focus();
      return;
    }
    setError(undefined);
    setWaiting(kind);
    startTransition(async () => {
      try {
        const result = await suggestIdeas(lessonId, index, draft);
        if (result.groups) setGroups(result.groups);
        setError(result.error);
      } catch {
        setError("Mất mạng rồi, em thử lại nhé.");
      }
    });
  }

  // Ý cùng nhóm nằm chung một dòng, ví dụ "Why: a break from school, new friends"
  function addIdea(word: string, idea: string) {
    const box = notes.current!;
    const lines = box.value.trimEnd().split("\n");
    const row = lines.findIndex((line) => line.startsWith(`${word}:`));
    if (row === -1) lines.push(`${word}: ${idea}`);
    else if (lines[row].includes(idea)) return;
    else lines[row] += `, ${idea}`;
    box.value = lines.join("\n").trimStart();
    autosave.change(box.value);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Nháp ý tưởng</span>
        <textarea
          ref={notes}
          rows={5}
          maxLength={MAX_NOTES}
          defaultValue={savedNotes}
          onChange={(event) => autosave.change(event.target.value)}
          onBlur={autosave.flush}
          className={`${inputClass} w-full text-base`}
        />
      </label>
      <p aria-live="polite" className="text-sm empty:hidden">
        {autosave.status === "saved" && (
          <span className="text-foreground/70">Đã lưu nháp</span>
        )}
        {autosave.status === "failed" && (
          <span className="text-red-600">
            Chưa lưu được nháp, em kiểm tra mạng nhé.
          </span>
        )}
      </p>
      {aiIdeas && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["new", "✨ AI gợi ý mới"],
              ["notes", "✨ AI gợi ý từ nháp của em"],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              disabled={pending}
              onClick={() => askAi(kind)}
              className="rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark disabled:opacity-60"
            >
              {pending && waiting === kind ? "AI đang nghĩ..." : label}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {groups && (
        <div className="flex flex-col gap-4 rounded-2xl bg-background px-4 py-3">
          <p className="text-sm text-foreground/70">
            Trả lời lần lượt từng câu hỏi. Bấm vào ý em thích để thêm vào nháp.
          </p>
          {groups.map((group) => (
            <section key={group.word}>
              <h3 className="font-bold text-accent-dark" lang="en">
                {group.question}
              </h3>
              <p className="mb-2 text-sm text-foreground/70">{group.vi}</p>
              <ul className="flex flex-wrap gap-2 text-sm">
                {group.ideas.map((idea) => (
                  <li key={idea.en}>
                    <button
                      type="button"
                      onClick={() => addIdea(group.word, idea.en)}
                      className="rounded-xl border border-accent-dark/20 bg-white px-3 py-2 text-left hover:bg-accent/30"
                    >
                      <span
                        lang="en"
                        className="block font-medium text-accent-dark"
                      >
                        {idea.en}
                      </span>
                      <span className="text-foreground/70">{idea.vi}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
