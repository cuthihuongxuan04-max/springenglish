import { inputClass } from "@/components/field";
import SolutionNote from "@/components/solution-note";
import { groupQuestions, type Question } from "@/lib/answer-key";
import { hasContent, type GuideItem } from "@/lib/guide";

// Phiếu để học sinh điền; tắt gợi ý và tự sửa lỗi của bàn phím vì đây là bài kiểm tra chính tả
export function AnswerSheet({
  questions,
  answers,
}: {
  questions: Question[];
  answers?: string[] | null;
}) {
  return groupQuestions(questions).map((group) => (
    <fieldset key={group.items[0].index} className="min-w-0">
      <legend className="mb-2 break-words font-medium">
        {group.section || "Phiếu trả lời"}
      </legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {group.items.map((item) => (
          <label key={item.index} className="flex min-w-0 items-center gap-2">
            <span className="w-8 shrink-0 text-right text-sm font-medium">
              {item.label}.
            </span>
            <input
              name="answer"
              maxLength={1000}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={item.open ? "Ghi nghĩa của từ" : undefined}
              defaultValue={answers?.[item.index]}
              className={`${inputClass} w-full`}
            />
          </label>
        ))}
      </div>
    </fieldset>
  ));
}

export function AnswerReview({
  questions,
  answers,
  results,
  answerKey,
  solution,
}: {
  questions: Question[];
  answers: string[];
  results: (boolean | null)[] | null;
  answerKey?: string[][];
  solution?: { items: GuideItem[]; labels: string[] };
}) {
  return (
    <div className="flex flex-col gap-4">
      {groupQuestions(questions).map((group) => (
        <div key={group.items[0].index}>
          {group.section && (
            <p className="mb-1 break-words font-medium">{group.section}</p>
          )}
          <ul
            className={`grid grid-cols-1 gap-x-6 gap-y-1 ${solution ? "" : "sm:grid-cols-2"}`}
          >
            {group.items.map((item) => {
              const answer = answers[item.index]?.trim();
              const wrong = results?.[item.index] === false;
              const right = results?.[item.index] === true;
              return (
                <li key={item.index} className="flex min-w-0 gap-2">
                  <span className="w-8 shrink-0 text-right text-foreground/70">
                    {item.label}.
                  </span>
                  <span className="min-w-0 break-words">
                    <span
                      className={
                        wrong ? "text-red-600" : right ? "text-accent-dark" : ""
                      }
                    >
                      {answer || "(bỏ trống)"}
                      {right && " ✓ đúng"}
                      {wrong && " ✗ sai"}
                    </span>
                    {wrong && answerKey?.[item.index] && (
                      <span className="block text-sm text-accent-dark">
                        Đáp án: {answerKey[item.index].join(" / ")}
                      </span>
                    )}
                    {solution && hasContent(solution.items[item.index]) && (
                      <SolutionNote
                        item={solution.items[item.index]}
                        label={solution.labels[item.index]}
                        accepted={answerKey?.[item.index] ?? []}
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
