import type { HardQuestion } from "@/lib/hard-questions";

const SHOWN = 10;

// Câu cả lớp hay sai của một bài tập, để giáo viên biết chữa câu nào trước
export default function HardQuestions({ items }: { items: HardQuestion[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {items.slice(0, SHOWN).map((item) => (
        <li
          key={item.index}
          className="rounded-2xl border border-accent-dark/20 px-4 py-3 text-sm"
        >
          <p className="flex flex-wrap justify-between gap-x-4">
            <span className="min-w-0 break-words text-foreground/70">
              {item.label}
            </span>
            <span className="font-bold text-red-600">
              {item.wrong}/{item.total} em sai
            </span>
          </p>
          {item.text && (
            <p className="mt-1 break-words text-base font-medium">
              {item.text}
            </p>
          )}
          <p className="mt-1 break-words text-accent-dark">
            <span className="font-medium">Đáp án:</span>{" "}
            {item.accepted.join(" / ")}
          </p>
          <p className="break-words">
            Các em làm:{" "}
            {item.mistakes
              .map(({ answer, count }) => `${answer} (${count} em)`)
              .join(", ")}
          </p>
          <details className="mt-1">
            <summary className="cursor-pointer text-foreground/70">
              Xem em nào sai
            </summary>
            <p className="mt-1 break-words">{item.names.join(", ")}</p>
          </details>
        </li>
      ))}
    </ol>
  );
}
