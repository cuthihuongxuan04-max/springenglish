"use client";

import { useState } from "react";
import ExerciseSection from "@/components/exercise-section";
import SlotInput from "@/components/slot-input";
import WorksheetView from "@/components/worksheet-view";
import {
  parseAccepted,
  removeQuestion,
  sheetExercises,
  type Worksheet,
} from "@/lib/worksheet";

// Bài làm trên web hiện ra để giáo viên kiểm tra và sửa đáp án trước khi giao
export default function WorksheetPreview({
  initial,
  answersOnly = false,
}: {
  initial: Worksheet;
  // Đã có học sinh nộp thì chỉ sửa được đáp án
  answersOnly?: boolean;
}) {
  const [worksheet, setWorksheet] = useState(initial);
  const [texts, setTexts] = useState(() =>
    initial.key.map((item) => item.accepted.join(" / ")),
  );

  function remove(index: number) {
    setWorksheet(removeQuestion(worksheet, index));
    setTexts(texts.filter((_, i) => i !== index));
  }

  const key = worksheet.key.map((item, index) => ({
    ...item,
    accepted: parseAccepted(worksheet.sheet.inputs[index], texts[index]),
  }));
  const missing = key.filter((item) => item.accepted.length === 0).length;

  const slot = (index: number) => {
    const input = worksheet.sheet.inputs[index];
    const { label } = key[index];
    const isEmpty = key[index].accepted.length === 0;
    const isBlock =
      input.kind === "long" ||
      input.kind === "essay" ||
      input.options?.some((option) => option.text !== undefined);
    return (
      <span
        className={`${isBlock ? "flex items-start" : "inline-flex items-center"} gap-1 rounded-xl ${
          isEmpty ? "outline outline-red-400" : ""
        }`}
      >
        <span className={isBlock ? "min-w-0 flex-1" : ""}>
          <SlotInput
            input={input}
            name={`key-${index}`}
            label={`Đáp án câu ${label}`}
            value={texts[index]}
            onChange={(value) =>
              setTexts(texts.map((text, i) => (i === index ? value : text)))
            }
          />
        </span>
        {!answersOnly && (
          <button
            type="button"
            onClick={() => remove(index)}
            aria-label={`Bỏ câu ${label}`}
            title="Đây không phải câu hỏi, bỏ đi"
            className="shrink-0 rounded-full px-2 leading-6 text-foreground/50 hover:text-red-600"
          >
            ×
          </button>
        )}
      </span>
    );
  };

  return (
    <>
      <input
        type="hidden"
        name="worksheet"
        value={JSON.stringify({ sheet: worksheet.sheet, key })}
      />
      <div aria-live="polite" className="text-sm">
        <p className="font-medium text-accent-dark">
          {key.length} câu, web tự chấm {key.length - missing} câu.
        </p>
        {missing > 0 && (
          <p className="text-red-600">
            {missing} câu chưa có đáp án (ô viền đỏ). Để trống thì web không
            chấm câu đó.
          </p>
        )}
        {worksheet.hasPictures && (
          <p className="text-red-600">
            Đề có hình, web không hiện được hình. Bạn gửi kèm hình ở ô File gửi
            kèm nhé.
          </p>
        )}
        <p className="text-foreground/70">
          Kiểm tra lại đáp án bên dưới. Nhiều đáp án đúng thì cách nhau bằng dấu
          /.
        </p>
      </div>
      <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-accent-dark/20 px-4 py-3">
        {sheetExercises(worksheet.sheet).map((exercise, index) => (
          <ExerciseSection key={index} exercise={exercise}>
            <WorksheetView
              sheet={exercise.sheet}
              slot={(at) => slot(exercise.first + at)}
            />
          </ExerciseSection>
        ))}
      </div>
    </>
  );
}
