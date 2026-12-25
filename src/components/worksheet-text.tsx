import type { ReactNode } from "react";

// Chữ trong đề chỉ có <b>, <u>, <s>, có thể lồng nhau. Lời giải thêm <e> là dẫn chứng được
// gạch chân, <q> là số câu ghi bên cạnh.
function renderMarks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /<(b|u|s|e|q)>([\s\S]*?)<\/\1>/g;
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(from, match.index));
    const inside = renderMarks(match[2]);
    if (match[1] === "q") {
      parts.push(
        // data-slot: không tính là chữ của đề khi tô màu
        <span
          key={match.index}
          data-slot
          className="mx-1 inline-block select-none whitespace-nowrap rounded-md bg-accent-dark px-1.5 text-sm leading-6 font-bold text-white"
        >
          {inside}
        </span>,
      );
    } else if (match[1] === "e") {
      parts.push(
        <span
          key={match.index}
          className="underline decoration-accent-dark decoration-2 underline-offset-4"
        >
          {inside}
        </span>,
      );
    } else {
      const Tag = match[1] as "b" | "u" | "s";
      parts.push(
        <Tag
          key={match.index}
          className={Tag === "u" ? "underline-offset-4" : undefined}
        >
          {inside}
        </Tag>,
      );
    }
    from = match.index + match[0].length;
  }
  parts.push(text.slice(from));
  return parts;
}

export default function WorksheetText({ text }: { text: string }) {
  return <>{renderMarks(text)}</>;
}
