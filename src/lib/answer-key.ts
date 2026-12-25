export type Question = { section: string; label: string; open: boolean };
export type KeyItem = { section: string; label: string; accepted: string[] };

const MAX_QUESTIONS = 300;
const OPEN = String.raw`(?:\*|nghĩa)`;
// "11-20 nghĩa"
const openRange = new RegExp(
  String.raw`^(\d{1,3})\s*(?:-|–|đến)\s*(\d{1,3})\s*[.):]?\s*${OPEN}$`,
  "iu"
);
// "1A 2C 3B" hoặc "1. T 2. F 3. NG" trên cùng một dòng
const choice = String.raw`(\d{1,3})\s*[.):-]?\s*(NG|[A-H]|[TFYN])(?![\p{L}\d])`;
const choiceLine = new RegExp(String.raw`^(?:${choice}[\s,;|]*){2,}$`, "iu");
const single = /^(\d{1,3})\s*[.):-]?\s*(.*)$/u;
const openAnswer = new RegExp(`^${OPEN}$`, "iu");

// Mỗi dòng một câu; dòng không bắt đầu bằng số là tên phần (Bài 1, Exercise 2...)
export function parseAnswerKey(text: string): {
  items: KeyItem[];
  error?: string;
} {
  const items: KeyItem[] = [];
  const seen = new Set<string>();
  let section = "";
  let error: string | undefined;

  function add(label: string, accepted: string[]) {
    const place = section ? ` (${section})` : "";
    const id = `${section}\n${label}`;
    if (seen.has(id)) {
      error ??= `Câu ${label}${place} bị trùng. Nếu file có nhiều bài, hãy ghi tên bài ở một dòng riêng phía trên.`;
    }
    seen.add(id);
    items.push({ section, label, accepted });
  }

  for (const rawLine of text.normalize("NFC").split("\n")) {
    const line = rawLine.replace(/\s+/gu, " ").trim();
    if (!line) continue;

    const range = line.match(openRange);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (to < from) error ??= `Dòng "${line}" ghi ngược số câu.`;
      for (let n = from; n <= to; n++) add(String(n), []);
      continue;
    }
    if (choiceLine.test(line)) {
      for (const [, label, answer] of line.matchAll(new RegExp(choice, "giu"))) {
        add(String(Number(label)), [answer.toUpperCase()]);
      }
      continue;
    }
    const match = line.match(single);
    if (!match) {
      section = line.replace(/\s*:$/, "").slice(0, 200);
      continue;
    }
    const label = String(Number(match[1]));
    const answer = match[2].trim();
    if (openAnswer.test(answer)) {
      add(label, []);
      continue;
    }
    const accepted = answer
      .split("/")
      .map((part) => part.trim())
      .filter((part) => /[^\s.,;:!?]/u.test(part));
    if (accepted.length === 0) {
      error ??= `Câu ${label}${section ? ` (${section})` : ""} chưa có đáp án. Câu tra nghĩa thì ghi chữ "nghĩa".`;
    }
    add(label, accepted);
  }

  if (items.length > MAX_QUESTIONS) {
    error ??= `Phiếu có tối đa ${MAX_QUESTIONS} câu.`;
  }
  return { items, error };
}

export function formatAnswerKey(questions: Question[], answers: string[][]) {
  const lines: string[] = [];
  let section = "";
  questions.forEach((question, index) => {
    if (question.section !== section) {
      section = question.section;
      lines.push(section);
    }
    const answer = question.open ? "nghĩa" : answers[index]?.join(" / ");
    lines.push(`${question.label}. ${answer ?? ""}`);
  });
  return lines.join("\n");
}

// Gom câu theo phần, giữ vị trí gốc vì câu trả lời được lưu theo thứ tự
export function groupQuestions(questions: Question[]) {
  const groups: { section: string; items: (Question & { index: number })[] }[] =
    [];
  questions.forEach((question, index) => {
    const last = groups[groups.length - 1];
    if (last?.section === question.section) {
      last.items.push({ ...question, index });
    } else {
      groups.push({
        section: question.section,
        items: [{ ...question, index }],
      });
    }
  });
  return groups;
}
