"use client";

import { useEffect, useState } from "react";
import { submitScriptPractice } from "@/app/student/homework/actions";
import ActionForm from "@/components/action-form";
import ExerciseSection, {
  type PlayableExercise,
} from "@/components/exercise-section";
import ReadingTools from "@/components/reading-tools";
import ScriptView from "@/components/script-view";
import SlotInput from "@/components/slot-input";
import { splitScripts } from "@/lib/guide";
import { SLOT } from "@/lib/worksheet";

// Bài nghe dưới 70%: em nghe lại và điền từ còn thiếu trong script, xong mới xem được lời giải
export default function ScriptPractice({
  assignmentId,
  script,
  listening,
  draftKey,
  marksKey,
}: {
  assignmentId: string;
  // Chỗ trống là ký tự SLOT, đáp án không có ở đây. Bài nghe đã đạt thì phần script để trống.
  script: string;
  // Các bài nghe, cùng thứ tự với script
  listening: PlayableExercise[];
  draftKey: string;
  marksKey: string;
}) {
  const total = script.split(SLOT).length - 1;
  const [answers, setAnswers] = useState<string[]>(() =>
    Array.from({ length: total }, () => ""),
  );

  useEffect(() => {
    try {
      const draft: unknown = JSON.parse(localStorage.getItem(draftKey) ?? "");
      if (
        Array.isArray(draft) &&
        draft.length === total &&
        draft.every((answer) => typeof answer === "string")
      ) {
        // Máy chủ không đọc được bài nháp nên phải điền sau khi trang đã mở
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setAnswers(draft);
      }
    } catch {
      // Chưa có bài nháp, hoặc trình duyệt không cho lưu
    }
  }, [draftKey, total]);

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
  const parts = splitScripts(script);
  const startOf = (part: number) =>
    parts.slice(0, part).join("").split(SLOT).length - 1;

  return (
    <ActionForm
      action={submitScriptPractice}
      buttonLabel="Nộp và xem lời giải"
      confirmMessage="Nộp xong em không sửa phần này được nữa. Em muốn nộp?"
    >
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <ReadingTools storageKey={marksKey} assignmentId={assignmentId}>
        {parts.map((text, part) => {
          if (!text.trim() || !listening[part]) return null;
          const start = startOf(part);
          return (
            <ExerciseSection key={part} exercise={listening[part]}>
              <ScriptView
                script={text}
                part={part}
                slot={(at) => {
                  const index = start + at;
                  return (
                    <span className="whitespace-nowrap">
                      <b className="text-accent-dark">({at + 1})</b>
                      <SlotInput
                        input={{ kind: "text" }}
                        name={`gap-${index}`}
                        label={`Chỗ trống ${at + 1}`}
                        value={answers[index] ?? ""}
                        onChange={(value) => change(index, value)}
                      />
                    </span>
                  );
                }}
              />
            </ExerciseSection>
          );
        })}
      </ReadingTools>
      {answers.map((answer, index) => (
        <input key={index} type="hidden" name="answer" value={answer} />
      ))}
      <p
        className={`text-sm font-medium ${done < total ? "text-red-600" : "text-accent-dark"}`}
      >
        Đã điền {done}/{total} chỗ
      </p>
    </ActionForm>
  );
}
