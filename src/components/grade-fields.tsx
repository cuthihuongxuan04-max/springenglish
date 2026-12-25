"use client";

import { useState } from "react";
import Field, { inputClass } from "@/components/field";
import { gradeFromCounts } from "@/lib/homework";

export default function GradeFields({
  savedScore,
  savedFeedback,
}: {
  savedScore: number | null;
  savedFeedback: string;
}) {
  const [total, setTotal] = useState("");
  const [correct, setCorrect] = useState("");
  const [blank, setBlank] = useState("");
  const [score, setScore] = useState(savedScore?.toString() ?? "");
  const [feedback, setFeedback] = useState(savedFeedback);

  const result =
    total && correct
      ? gradeFromCounts(Number(total), Number(correct), Number(blank))
      : null;
  const counts = [
    { label: "Tổng số câu", value: total, set: setTotal },
    { label: "Số câu đúng", value: correct, set: setCorrect },
    { label: "Số câu bỏ trống", value: blank, set: setBlank },
  ];

  return (
    <>
      <div className="flex flex-col gap-3 rounded-xl bg-background px-4 py-3">
        <div className="grid grid-cols-3 items-end gap-2">
          {counts.map((item) => (
            <Field key={item.label} label={item.label}>
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={item.value}
                onChange={(event) => item.set(event.target.value)}
                className={`${inputClass} w-full bg-white px-2`}
              />
            </Field>
          ))}
        </div>
        {total && correct && !result && (
          <p className="text-sm text-red-600">
            Số câu đúng và bỏ trống cộng lại không được quá tổng số câu.
          </p>
        )}
        <button
          type="button"
          disabled={!result}
          onClick={() => {
            if (!result) return;
            setScore(String(result.score));
            setFeedback(result.feedback);
          }}
          className="self-start rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark disabled:opacity-60"
        >
          Tự tính điểm và nhận xét
        </button>
      </div>
      <Field label="Điểm (0 đến 10)">
        <input
          type="number"
          name="score"
          required
          min={0}
          max={10}
          step={0.1}
          value={score}
          onChange={(event) => setScore(event.target.value)}
          className={`${inputClass} sm:w-32`}
        />
      </Field>
      <Field label="Nhận xét">
        <textarea
          name="feedback"
          rows={3}
          maxLength={5000}
          value={feedback}
          onChange={(event) => setFeedback(event.target.value)}
          className={inputClass}
        />
      </Field>
    </>
  );
}
