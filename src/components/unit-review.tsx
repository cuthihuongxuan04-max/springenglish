"use client";

import { useState, useTransition } from "react";
import { reviewUnitMistake } from "@/app/student/units/actions";
import {
  emptyAnswer,
  isBlank,
  QuestionInput,
  Verdict,
} from "@/components/unit-question";
import {
  describeItem,
  itemAnswer,
  type UnitItem,
  type UnitKey,
} from "@/lib/units";

type Result = { right: boolean; key: UnitKey };

// Ôn lần lượt từng câu từng sai, hết lượt thì tải lại trang để lấy lượt mới
export default function UnitReview({ items: loaded }: { items: UnitItem[] }) {
  // Giữ nguyên danh sách lúc mở trang, dù máy chủ có gửi danh sách mới khi đang ôn
  const [items] = useState(loaded);
  const [place, setPlace] = useState(0);
  const [answer, setAnswer] = useState(() =>
    items[0] ? emptyAnswer(items[0].kind) : "",
  );
  const [result, setResult] = useState<Result>();
  const [fixed, setFixed] = useState(0);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const item = items[place];

  function check() {
    setError(undefined);
    startTransition(async () => {
      try {
        const reply = await reviewUnitMistake(
          item.exercise_id,
          item.item,
          answer,
        );
        if ("error" in reply) {
          setError(reply.error);
          return;
        }
        setResult(reply);
        if (reply.right) setFixed(fixed + 1);
      } catch {
        setError("Chưa kiểm tra được, em thử lại nhé.");
      }
    });
  }

  function next() {
    setResult(undefined);
    setError(undefined);
    setPlace(place + 1);
    if (items[place + 1]) setAnswer(emptyAnswer(items[place + 1].kind));
  }

  if (items.length === 0) {
    return (
      <p className="rounded-2xl bg-background px-4 py-8 text-center font-medium">
        Em không còn câu sai nào. Giỏi quá!
      </p>
    );
  }
  if (!item) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-background px-4 py-8 text-center">
        <p className="text-lg font-medium">
          Em đã sửa đúng {fixed}/{items.length} câu
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-full bg-accent-dark px-8 py-3 font-medium text-white"
        >
          Ôn tiếp
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="flex flex-wrap justify-between gap-x-4 text-sm text-foreground/70">
        <span className="min-w-0 break-words">{describeItem(item)}</span>
        <span>
          {place + 1}/{items.length}
        </span>
      </p>
      <div className="rounded-2xl border border-accent-dark/20 px-4 py-3">
        <QuestionInput
          key={place}
          kind={item.kind}
          question={{ ...item.question, label: String(place + 1) }}
          value={answer}
          correct={result?.key}
          onChange={setAnswer}
        />
        <div aria-live="polite">
          {result && (
            <Verdict
              right={result.right}
              answer={itemAnswer(item, result.key)}
              explain={result.key.explain}
            />
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={result ? next : check}
        disabled={pending || (!result && isBlank(answer))}
        className="rounded-full bg-accent-dark px-6 py-3 font-medium text-white disabled:opacity-60 sm:self-start"
      >
        {pending ? "Đang kiểm tra..." : result ? "Câu tiếp theo" : "Kiểm tra"}
      </button>
    </div>
  );
}
