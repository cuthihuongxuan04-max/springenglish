// Chữ học sinh tô màu: [đoạn số mấy, từ ký tự, đến ký tự, màu], tính trong chữ của đoạn đó
export type Mark = [block: number, start: number, end: number, color: number];

// Màu nằm trong globals.css: ::highlight(mark-yellow)...
export const markColors = [
  { name: "mark-yellow", label: "Tô màu vàng", className: "bg-[#fde047]" },
  { name: "mark-pink", label: "Tô màu hồng", className: "bg-[#ffd3df]" },
  { name: "mark-blue", label: "Tô màu xanh dương", className: "bg-[#bae6fd]" },
];

// Tô đè lên màu khác thì lấy màu mới, cùng màu mà chồng hoặc sát nhau thì gộp làm một
export function addMarks(marks: Mark[], added: Mark[]): Mark[] {
  let result = marks;
  for (const mark of added) {
    const [block, start, end, color] = mark;
    if (end <= start) continue;
    result = result.flatMap((old): Mark[] => {
      if (old[0] !== block || old[3] === color) return [old];
      return [
        [block, old[1], Math.min(old[2], start), old[3]],
        [block, Math.max(old[1], end), old[2], old[3]],
      ];
    });
    result = [...result, mark];
  }
  const merged: Mark[] = [];
  for (const [block, start, end, color] of result
    .filter((mark) => mark[2] > mark[1])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const last = merged.at(-1);
    if (last && last[0] === block && last[3] === color && start <= last[2]) {
      last[2] = Math.max(last[2], end);
    } else merged.push([block, start, end, color]);
  }
  return merged;
}

export const findMark = (marks: Mark[], block: number, at: number) =>
  marks.find((mark) => mark[0] === block && mark[1] <= at && at < mark[2]);

export function parseMarks(saved: string | null): Mark[] {
  try {
    const marks: unknown = JSON.parse(saved ?? "");
    if (!Array.isArray(marks)) return [];
    return marks
      .filter(
        (mark) =>
          Array.isArray(mark) &&
          mark.length >= 3 &&
          mark.every((n) => Number.isInteger(n) && n >= 0),
      )
      .map(([block, start, end, color = 0]) => [
        block,
        start,
        end,
        color < markColors.length ? color : 0,
      ]);
  } catch {
    return [];
  }
}
