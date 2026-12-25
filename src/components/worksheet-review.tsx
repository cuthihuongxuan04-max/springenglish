import ExerciseSection, {
  type PlayableExercise,
} from "@/components/exercise-section";
import PassageSplit from "@/components/passage-split";
import ScriptView from "@/components/script-view";
import SolutionNote from "@/components/solution-note";
import WorksheetText from "@/components/worksheet-text";
import WorksheetView from "@/components/worksheet-view";
import { hasContent, type GuideItem } from "@/lib/guide";
import { markSheet, type Sheet } from "@/lib/worksheet";

type Review = {
  answers: string[];
  results: (boolean | null)[] | null;
  answerKey?: string[][];
  // Bài đọc hoặc script một bên, câu hỏi một bên
  split?: boolean;
  // Lời giải chi tiết, labels là số câu ghi cạnh dẫn chứng
  solution?: { items: GuideItem[]; labels: string[] };
};

// Đề kèm bài làm đã chấm: đúng màu xanh, sai màu đỏ, bên cạnh là đáp án (nếu được xem)
export default function WorksheetReview({
  exercises,
  scripts = [],
  answers,
  results,
  answerKey,
  split,
  solution,
}: Review & {
  exercises: (PlayableExercise & { sheet: Sheet })[];
  // Script của từng bài nghe, nếu được xem
  scripts?: string[];
}) {
  const listening = exercises.filter(({ kind }) => kind === "listening");
  return exercises.map((exercise) => {
    const { first, count, sheet, firstBlock } = exercise;
    const own = <T,>(list: T[]) => list.slice(first, first + count);
    const part = {
      answers: own(answers),
      results: results && own(results),
      answerKey: answerKey && own(answerKey),
      solution: solution && {
        items: own(solution.items),
        labels: own(solution.labels),
      },
    };
    const at = listening.indexOf(exercise);
    const script = scripts[at];
    const review = (
      <SheetReview
        {...part}
        sheet={sheet}
        firstBlock={firstBlock}
        split={split && !script}
      />
    );
    const scriptView = script && (
      <ScriptView script={script} solution={part.solution} part={at} />
    );
    return (
      <ExerciseSection key={first} exercise={exercise}>
        {script && split ? (
          <PassageSplit label="Script" passage={scriptView}>
            {review}
          </PassageSplit>
        ) : (
          <div className="flex flex-col gap-6">
            {scriptView}
            {review}
          </div>
        )}
      </ExerciseSection>
    );
  });
}

function SheetReview({
  sheet,
  firstBlock,
  answers,
  results,
  answerKey,
  split,
  solution,
}: Review & { sheet: Sheet; firstBlock: number }) {
  const marked = solution
    ? markSheet(
        sheet,
        solution.items.map(({ quote }, index) => ({
          quote,
          label: solution.labels[index],
        })),
      ).sheet
    : undefined;
  return (
    <WorksheetView
      marked={marked}
      after={
        solution &&
        ((indexes) =>
          indexes
            .filter((index) => hasContent(solution.items[index]))
            .map((index) => (
              <SolutionNote
                key={index}
                item={solution.items[index]}
                label={solution.labels[index]}
                accepted={answerKey?.[index] ?? []}
              />
            )))
      }
      split={split}
      sheet={sheet}
      firstBlock={firstBlock}
      slot={(index) => {
        const { kind, options = [] } = sheet.inputs[index];
        const answer = answers[index]?.trim() ?? "";
        const right = results?.[index] === true;
        const wrong = results?.[index] === false;
        const accepted = answerKey?.[index] ?? [];
        const verdict = right ? " ✓ đúng" : wrong ? " ✗ sai" : "";
        const color = right ? "text-accent-dark" : wrong ? "text-red-600" : "";

        if (options.some((option) => option.text !== undefined)) {
          return (
            <span className="flex flex-col">
              {options.map((option) => {
                const chosen = option.value === answer;
                const isKey = accepted.includes(option.value);
                return (
                  <span
                    key={option.value}
                    className={
                      chosen
                        ? `font-bold ${color}`
                        : isKey
                          ? "font-bold text-accent-dark"
                          : ""
                    }
                  >
                    {option.value}. <WorksheetText text={option.text ?? ""} />
                    {chosen && verdict}
                    {!chosen && isKey && " (đáp án)"}
                  </span>
                );
              })}
              {!answer && <span className="text-red-600">(bỏ trống)</span>}
            </span>
          );
        }
        return (
          <span
            className={
              kind === "text" || kind === "choice"
                ? "mx-1"
                : "block whitespace-pre-wrap rounded-xl bg-background px-4 py-2 leading-6"
            }
          >
            <span className={`font-bold ${color}`}>
              {answer || "(bỏ trống)"}
              {verdict}
            </span>
            {wrong && accepted.length > 0 && (
              <span className="text-accent-dark">
                {" "}
                (đáp án: {accepted.join(" / ")})
              </span>
            )}
          </span>
        );
      }}
    />
  );
}
