"use client";

import { useEffect, useRef, useState } from "react";
import { returnEssay } from "@/app/teacher/homework/actions";
import ConfirmButton from "@/components/confirm-button";
import { markClass } from "@/components/essay-review";
import { inputClass } from "@/components/field";
import {
  essayText,
  isPraise,
  markKinds,
  MAX_MARK_NOTE,
  sortMarks,
  splitEssay,
  type EssayMark,
} from "@/lib/essay";
import { createClient } from "@/lib/supabase/client";

type Draft = EssayMark & { at?: number };

// Chỗ đang bôi đen trong bài, tính theo số ký tự. null nếu bôi ở chỗ khác.
function readSelection(box: HTMLElement, text: string) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (
    !box.contains(range.startContainer) ||
    !box.contains(range.endContainer)
  ) {
    return null;
  }
  const before = range.cloneRange();
  before.selectNodeContents(box);
  before.setEnd(range.startContainer, range.startOffset);
  let start = before.toString().length;
  let end = start + range.toString().length;
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return end > start ? { start, end } : null;
}

// Giáo viên bôi đen chỗ sai, chọn loại lỗi và ghi cách sửa. Mỗi lần thêm, sửa, bỏ một lỗi
// thì web lưu luôn.
export default function EssayMarker({
  submissionId,
  content,
  marks: saved,
  returned,
}: {
  submissionId: string;
  content: string;
  marks: EssayMark[];
  // Đã trả bài, đang chờ em sửa
  returned: boolean;
}) {
  const text = essayText(content);
  const box = useRef<HTMLParagraphElement>(null);
  const [marks, setMarks] = useState(() => sortMarks(saved));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "failed">("");
  // Các lần lưu phải xếp hàng, lần sau không được tới trước lần trước
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);

  useEffect(() => {
    function follow() {
      const range = box.current && readSelection(box.current, text);
      if (!range) return;
      // Gõ vào ô cách sửa cũng có thể báo sự kiện này, khi đó chỗ bôi đen vẫn như cũ
      setDraft((old) =>
        old?.start === range.start && old.end === range.end
          ? old
          : { ...range, kind: "", note: "" },
      );
    }
    document.addEventListener("selectionchange", follow);
    return () => document.removeEventListener("selectionchange", follow);
  }, [text]);

  function save(next: EssayMark[]) {
    setMarks(next);
    setDraft(null);
    setStatus("saving");
    window.getSelection()?.removeAllRanges();
    const turn = ++latest.current;
    queue.current = queue.current.then(async () => {
      let failed = true;
      try {
        const { error } = await createClient().rpc("mark_essay", {
          p_submission_id: submissionId,
          p_content: content,
          p_marks: next,
          p_note: null,
          p_return: false,
        });
        failed = error !== null;
      } catch {
        // Mất mạng
      }
      if (turn === latest.current) setStatus(failed ? "failed" : "saved");
    });
  }

  function add({ at, ...mark }: Draft) {
    const others = marks.filter((_, index) => index !== at);
    save(sortMarks([...others, { ...mark, note: mark.note.trim() }]));
  }

  const overlaps =
    draft !== null &&
    draft.at === undefined &&
    marks.some(({ start, end }) => draft.start < end && draft.end > start);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-foreground/70">
        Bôi đen chỗ cần chữa. Bấm vào chỗ đã chữa để sửa.
      </p>
      <p
        ref={box}
        lang="en"
        className="whitespace-pre-wrap break-words rounded-xl bg-background px-4 py-3 leading-8"
      >
        {splitEssay(text, marks).map(({ text: part, mark }, index) =>
          mark === undefined ? (
            <span key={index}>{part}</span>
          ) : (
            <span
              key={index}
              role="button"
              tabIndex={0}
              data-n={mark + 1}
              onClick={() => setDraft({ ...marks[mark], at: mark })}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                setDraft({ ...marks[mark], at: mark });
              }}
              className={`cursor-pointer ${markClass(marks[mark])}`}
            >
              {part}
            </span>
          ),
        )}
      </p>

      {draft && (
        <div className="sticky bottom-2 z-10 flex flex-col gap-3 rounded-2xl border border-accent-dark/30 bg-card px-4 py-3 shadow-lg">
          <p className="line-clamp-2 break-words font-bold" lang="en">
            {text.slice(draft.start, draft.end)}
          </p>
          {overlaps ? (
            <p className="text-sm text-red-600">
              Chỗ này đã chữa rồi, bạn bấm vào đó để sửa.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 text-sm">
                {Object.entries(markKinds).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={draft.kind === kind}
                    onClick={() => setDraft({ ...draft, kind })}
                    className={`rounded-full px-3 py-1.5 font-medium ${
                      draft.kind === kind
                        ? "bg-accent-dark text-white"
                        : "bg-background text-accent-dark"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                value={draft.note}
                maxLength={MAX_MARK_NOTE}
                autoComplete="off"
                aria-label="Cách sửa"
                placeholder="Cách sửa hoặc gợi ý, không bắt buộc"
                onChange={(event) =>
                  setDraft({ ...draft, note: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                    return;
                  }
                  event.preventDefault();
                  if (draft.kind) add(draft);
                }}
                className={inputClass}
              />
            </>
          )}
          <div className="flex flex-wrap gap-3 text-sm font-medium">
            {!overlaps && (
              <button
                type="button"
                disabled={!draft.kind}
                onClick={() => add(draft)}
                className="rounded-full bg-accent-dark px-5 py-2 text-white disabled:opacity-60"
              >
                Lưu chỗ này
              </button>
            )}
            {draft.at !== undefined && (
              <button
                type="button"
                onClick={() =>
                  save(marks.filter((_, index) => index !== draft.at))
                }
                className="rounded-full border border-red-600/30 px-5 py-2 text-red-600"
              >
                Bỏ lỗi này
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                window.getSelection()?.removeAllRanges();
              }}
              className="rounded-full border border-accent-dark/30 px-5 py-2 text-accent-dark"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {marks.length > 0 && (
        <ol className="flex flex-col gap-1 text-sm">
          {marks.map((mark, index) => (
            <li key={index} className="break-words">
              <b
                className={isPraise(mark) ? "text-accent-dark" : "text-red-600"}
              >
                {index + 1}. {markKinds[mark.kind] ?? "Lỗi"}
              </b>
              {mark.note && `: ${mark.note}`}
            </li>
          ))}
        </ol>
      )}
      <p aria-live="polite" className="text-sm empty:hidden">
        {status === "saving" && "Đang lưu..."}
        {status === "saved" && (
          <span className="text-accent-dark">Đã lưu chỗ chữa.</span>
        )}
        {status === "failed" && (
          <span className="text-red-600">
            Chưa lưu được. Bạn kiểm tra mạng, hoặc tải lại trang vì có thể em
            vừa nộp bản mới.{" "}
            <button
              type="button"
              onClick={() => save(marks)}
              className="font-medium underline"
            >
              Lưu lại
            </button>
          </span>
        )}
      </p>
      {returned ? (
        <p className="text-sm font-medium text-accent-dark">
          Đã trả bài, đang chờ em sửa lại.
        </p>
      ) : (
        marks.length > 0 && (
          <ConfirmButton
            action={async () => {
              await queue.current;
              return returnEssay(submissionId, content, marks);
            }}
            label="Trả bài cho em sửa lại"
          />
        )
      )}
    </div>
  );
}
