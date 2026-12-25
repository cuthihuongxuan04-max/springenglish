import type { ReactNode } from "react";
import WorksheetText from "@/components/worksheet-text";
import { plainScript, speakerOf, type GuideItem } from "@/lib/guide";
import { markEvidence, SLOT } from "@/lib/worksheet";

// Số thứ tự đoạn để tô màu, không được trùng với các đoạn của đề
const FIRST_BLOCK = 100_000;
const BLOCKS_PER_SCRIPT = 10_000;

// Script bài nghe, mỗi dòng một đoạn. Có slot thì chỗ trống thứ n được vẽ bằng slot(n).
export default function ScriptView({
  script,
  solution,
  slot,
  part = 0,
}: {
  script: string;
  solution?: { items: GuideItem[]; labels: string[] };
  slot?: (index: number) => ReactNode;
  // Script của bài nghe thứ mấy trên trang, đếm từ 0
  part?: number;
}) {
  const lines = plainScript(script)
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const end = speakerOf(line);
      return end ? `<b>${line.slice(0, end)}</b>${line.slice(end)}` : line;
    });
  const all = lines.map((_, index) => index);
  const { blocks } = markEvidence(
    lines,
    (solution?.items ?? []).map(({ quote }, index) => ({
      quote,
      label: solution!.labels[index],
      within: all,
    })),
  );
  const starts = blocks.map((_, index) =>
    (blocks.slice(0, index) as string[]).reduce(
      (total, block) => total + block.split(SLOT).length - 1,
      0,
    ),
  );
  return (
    <div
      lang="en"
      className="flex flex-col gap-2 text-justify leading-8 hyphens-auto"
    >
      {(blocks as string[]).map((block, index) => (
        <p
          key={index}
          data-block={FIRST_BLOCK + part * BLOCKS_PER_SCRIPT + index}
          className="whitespace-pre-line break-words"
        >
          {block.split(SLOT).flatMap((part, i, parts) => [
            <WorksheetText key={`text-${i}`} text={part} />,
            ...(slot && i < parts.length - 1
              ? [
                  <span key={`slot-${i}`} data-slot>
                    {slot(starts[index] + i)}
                  </span>,
                ]
              : []),
          ])}
        </p>
      ))}
    </div>
  );
}
