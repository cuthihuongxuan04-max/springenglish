"use client";

import { useEffect, useState } from "react";
import ExerciseSection, {
  type PlayableExercise,
} from "@/components/exercise-section";
import SlotInput from "@/components/slot-input";
import WorksheetView from "@/components/worksheet-view";
import type { Question } from "@/lib/answer-key";
import type { Sheet } from "@/lib/worksheet";

// Học sinh làm bài ngay trên đề. Bài đang làm dở được giữ trên máy của em, lỡ tắt trang
// thì mở lại vẫn còn.
export default function WorksheetForm({
  exercises,
  questions,
  answers: submitted,
  draftKey,
}: {
  exercises: (PlayableExercise & { sheet: Sheet })[];
  questions: Question[];
  answers?: string[] | null;
  draftKey: string;
}) {
  const [answers, setAnswers] = useState(
    () => submitted ?? questions.map(() => ""),
  );

  useEffect(() => {
    if (submitted) return;
    try {
      const draft: unknown = JSON.parse(localStorage.getItem(draftKey) ?? "");
      if (
        Array.isArray(draft) &&
        draft.length === questions.length &&
        draft.every((answer) => typeof answer === "string")
      ) {
        // Máy chủ không đọc được bài nháp nên phải điền sau khi trang đã mở
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setAnswers(draft);
      }
    } catch {
      // Chưa có bài nháp, hoặc trình duyệt không cho lưu
    }
  }, [draftKey, questions.length, submitted]);

  function change(index: number, value: string) {
    const next = answers.map((answer, i) => (i === index ? value : answer));
    setAnswers(next);
    try {
      localStorage.setItem(draftKey, JSON.stringify(next));
    } catch {
      // Không lưu được bài nháp thì em vẫn làm và nộp bình thường
    }
  }

  const done = answers.filter((answer) => answer.trim()).length;

  return (
    <>
      {exercises.map((exercise) => (
        <ExerciseSection key={exercise.first} exercise={exercise}>
          <WorksheetView
            split={exercise.kind !== "listening"}
            sheet={exercise.sheet}
            firstBlock={exercise.firstBlock}
            slot={(at) => {
              const input = exercise.sheet.inputs[at];
              const index = exercise.first + at;
              return (
                <SlotInput
                  input={input}
                  name={`question-${index}`}
                  label={`Câu ${questions[index].label}`}
                  value={answers[index]}
                  onChange={(value) => change(index, value)}
                  placeholder={input.words ? `${input.words} từ` : undefined}
                />
              );
            }}
          />
        </ExerciseSection>
      ))}
      {answers.map((answer, index) => (
        <input key={index} type="hidden" name="answer" value={answer} />
      ))}
      <p
        className={`text-sm font-medium ${done < answers.length ? "text-red-600" : "text-accent-dark"}`}
      >
        Đã làm {done}/{answers.length} câu
      </p>
    </>
  );
}
