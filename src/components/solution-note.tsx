import type { GuideItem } from "@/lib/guide";

// Lời giải của một câu, đặt ngay dưới câu đó
export default function SolutionNote({
  item,
  label,
  accepted,
}: {
  item: GuideItem;
  label: string;
  accepted: string[];
}) {
  const { quote, quoteVi, questionVi, why } = item;
  const options = item.options.filter((option) => option.vi || option.why);
  return (
    <div
      lang="vi"
      className="flex flex-col gap-2 whitespace-normal break-words rounded-xl bg-background px-4 py-3 text-base leading-7"
    >
      <p className="font-bold text-accent-dark">
        {label}
        {accepted.length > 0 && <>: {accepted.join(" / ")}</>}
      </p>
      {questionVi && (
        <p>
          <b>Nghĩa câu này:</b> {questionVi}
        </p>
      )}
      {quote && (
        <div>
          <p>
            <b>Dẫn chứng:</b> <span lang="en">“{quote}”</span>
          </p>
          {quoteVi && <p className="text-foreground/70">{quoteVi}</p>}
        </div>
      )}
      {why && (
        <p>
          <b>Vì sao đúng:</b> {why}
        </p>
      )}
      {options.length > 0 && (
        <ul className="flex flex-col gap-1">
          {options.map(({ value, vi, why: reason }) => {
            const right = accepted.includes(value);
            return (
              <li key={value}>
                <b className={right ? "text-accent-dark" : "text-red-600"}>
                  {value} {right ? "✓" : "✗"}
                </b>{" "}
                {vi}
                {reason && !right && (
                  <span className="text-foreground/70">
                    {vi && ". "}
                    {reason}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <span data-solution={label} className="block h-px" />
    </div>
  );
}
