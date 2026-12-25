import type { ReactNode } from "react";
import PassageSplit from "@/components/passage-split";
import WorksheetText from "@/components/worksheet-text";
import {
  placeQuestions,
  SLOT,
  splitPassages,
  type Placed,
  type Sheet,
} from "@/lib/worksheet";

const isTitle = (text: string) =>
  /^\s*<b>[\s\S]*<\/b>\s*$/.test(text) && text.length < 120;

// Đề bài với chỗ trả lời thứ n được vẽ bằng slot(n)
export default function WorksheetView({
  sheet,
  slot,
  split = false,
  marked = sheet,
  after,
  firstBlock = 0,
}: {
  sheet: Sheet;
  slot: (index: number) => ReactNode;
  // Bài đọc một bên, câu hỏi một bên
  split?: boolean;
  // Đề đã gạch chân dẫn chứng
  marked?: Sheet;
  // Lời giải đặt ngay dưới đoạn có các câu này
  after?: (indexes: number[]) => ReactNode;
  // Đề có nhiều bài thì số thứ tự đoạn để tô màu được đếm tiếp từ bài trước
  firstBlock?: number;
}) {
  const fill = ({ text, start }: Placed) =>
    text.split(SLOT).flatMap((part, i) => [
      <WorksheetText key={`text-${i}`} text={part} />,
      ...(i < text.split(SLOT).length - 1
        ? [
            <span key={`slot-${i}`} data-slot>
              {slot(start + i)}
            </span>,
          ]
        : []),
    ]);

  const countSlots = (text: string) => text.split(SLOT).length - 1;
  const slotsIn = (block: Placed | Placed[][]) =>
    [block]
      .flat(2)
      .flatMap(({ text, start }) =>
        Array.from({ length: countSlots(text) }, (_, i) => start + i),
      );

  const drawBlock = (block: Placed | Placed[][], index: number) => {
    if (Array.isArray(block)) {
      return (
        <div
          key={index}
          data-block={firstBlock + index}
          className="overflow-x-auto"
        >
          <table className="w-full border-collapse">
            <tbody>
              {block.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      className="whitespace-pre-wrap border border-accent-dark/20 px-3 py-1.5 align-top"
                    >
                      {fill(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    if (!block.text) return <div key={index} className="h-2" />;
    return (
      <div
        key={index}
        data-block={firstBlock + index}
        className={`whitespace-pre-wrap break-words ${
          isTitle(block.text) ? "mt-2 text-accent-dark" : ""
        }`}
      >
        {fill(block)}
      </div>
    );
  };
  const drawn = placeQuestions(marked).map((block, index) => {
    const indexes = after ? slotsIn(block) : [];
    if (!after || indexes.length === 0) return drawBlock(block, index);
    return (
      <div key={index} className="flex flex-col gap-2">
        {drawBlock(block, index)}
        {after(indexes)}
      </div>
    );
  });
  const column = (indexes: number[]) => (
    <div className="@container flex flex-col gap-2">
      {indexes.map((index) => drawn[index])}
    </div>
  );
  const parts = split
    ? splitPassages(sheet)
    : [{ passage: [], questions: drawn.map((_, index) => index) }];

  return (
    <div lang="en" className="flex flex-col gap-8 leading-8">
      {parts.map(({ passage, questions }, index) =>
        passage.length > 0 ? (
          <PassageSplit
            key={index}
            // Khoảng trắng liền nhau phải được gộp lại thì chữ mới căn đều hai bên
            passage={
              <div className="text-justify hyphens-auto *:*:whitespace-pre-line">
                {column(passage)}
              </div>
            }
          >
            {column(questions)}
          </PassageSplit>
        ) : (
          <div key={index}>{column(questions)}</div>
        ),
      )}
    </div>
  );
}
