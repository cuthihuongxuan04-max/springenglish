// Chữa bài viết ngay trên bài. Vị trí của lỗi tính trên essayText(content).
export type EssayMark = {
  start: number;
  end: number;
  kind: string;
  note: string;
};
export type EssayVersion = {
  number: number;
  content: string;
  marks: EssayMark[];
  score: number | null;
  feedback: string;
};

export const markKinds: Record<string, string> = {
  tense: "Thì",
  grammar: "Ngữ pháp",
  word: "Từ vựng",
  spelling: "Chính tả",
  article: "Mạo từ, giới từ",
  structure: "Cấu trúc câu",
  idea: "Ý, liên kết",
  good: "Viết hay",
};
export const isPraise = ({ kind }: Pick<EssayMark, "kind">) => kind === "good";
export const MAX_MARK_NOTE = 500;

// Trình duyệt đổi mọi kiểu xuống dòng thành \n nên phải đổi trước rồi mới đếm vị trí
export const essayText = (content: string) => content.replace(/\r\n?/g, "\n");

export const sortMarks = (marks: EssayMark[]) =>
  marks.toSorted((a, b) => a.start - b.start);

// Cắt bài thành các đoạn thường và đoạn có lỗi. marks phải xếp theo vị trí.
export function splitEssay(text: string, marks: EssayMark[]) {
  const parts: { text: string; mark?: number }[] = [];
  let from = 0;
  marks.forEach(({ start, end }, index) => {
    if (start < from || end > text.length) return;
    if (start > from) parts.push({ text: text.slice(from, start) });
    parts.push({ text: text.slice(start, end), mark: index });
    from = end;
  });
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

// "Thì: 3 lỗi, Chính tả: 1 lỗi"
export function countKinds(marks: EssayMark[]) {
  return Object.entries(markKinds)
    .map(([kind, label]) => ({
      label,
      count: marks.filter((mark) => mark.kind === kind && !isPraise(mark))
        .length,
    }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
    .map(({ label, count }) => `${label}: ${count} lỗi`)
    .join(", ");
}

export const countWords = (text: string) =>
  text.trim() ? text.trim().split(/\s+/).length : 0;
