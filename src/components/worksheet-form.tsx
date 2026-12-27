"use client";

import ExerciseSection, {
  type PlayableExercise,
} from "@/components/exercise-section";
import SlotInput from "@/components/slot-input";
import WorksheetView from "@/components/worksheet-view";
import type { Question } from "@/lib/answer-key";
import { useAnswers } from "@/lib/use-answers";
import type { Sheet } from "@/lib/worksheet";

// Học sinh làm bài ngay trên đề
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
  const { answers, change } = useAnswers(questions.length, submitted, draftKey);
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
