import MarkedText from "@/components/marked-text";
import type { createClient } from "@/lib/supabase/server";
import {
  describeItem,
  itemAnswer,
  optionLetter,
  type UnitItem,
  type UnitKey,
} from "@/lib/units";

type HardQuestion = UnitItem & {
  title: string;
  answer_key: UnitKey;
  wrong: number;
  total: number;
  names: string;
};

// Các câu nhiều em trong lớp sai nhất ở lần làm đầu
export default async function UnitHardQuestions({
  supabase,
  classId,
  exerciseId,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  classId: string;
  // Bỏ trống là xem mọi bài
  exerciseId?: string;
}) {
  const { data, error } = await supabase.rpc("unit_hard_questions", {
    p_class_id: classId,
    p_exercise_id: exerciseId ?? null,
  });
  const rows = data as HardQuestion[] | null;
  if (error || !rows) {
    return (
      <p className="text-sm text-red-600">
        Không tải được các câu hay sai, vui lòng tải lại trang.
      </p>
    );
  }
  if (rows.length === 0) {
    return <p className="text-sm text-foreground/70">Chưa có câu nào sai.</p>;
  }
  return (
    <ol className="flex flex-col gap-3">
      {rows.map((row) => (
        <li
          key={`${row.exercise_id}-${row.item}`}
          className="rounded-2xl border border-accent-dark/20 px-4 py-3"
        >
          <p className="flex flex-wrap justify-between gap-x-4 text-sm">
            <span className="min-w-0 break-words text-foreground/70">
              {!exerciseId && `${describeItem(row)}: ${row.title}, `}câu{" "}
              {row.question.label}
            </span>
            <span className="font-bold text-red-600">
              {row.wrong}/{row.total} em sai
            </span>
          </p>
          {row.question.text && (
            <p className="mt-1 whitespace-pre-line break-words font-medium">
              <MarkedText text={row.question.text} />
            </p>
          )}
          {row.question.options.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
              {row.question.options.map((option, index) => (
                <span key={index} className="min-w-0">
                  {optionLetter(index)}. <MarkedText text={option} />
                </span>
              ))}
            </p>
          )}
          <p className="mt-1 whitespace-pre-line break-words text-sm text-accent-dark">
            <span className="font-medium">Đáp án:</span>{" "}
            <MarkedText text={itemAnswer(row, row.answer_key)} />
          </p>
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer text-foreground/70">
              Xem em nào sai
            </summary>
            <p className="mt-1 break-words">{row.names}</p>
          </details>
        </li>
      ))}
    </ol>
  );
}
