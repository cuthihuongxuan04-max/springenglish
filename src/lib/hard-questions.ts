import type { Question } from "@/lib/answer-key";
import type { Submission } from "@/lib/homework";
import { placeQuestions, SLOT, type Sheet } from "@/lib/worksheet";

export type HardQuestion = {
  index: number;
  label: string;
  // Câu hỏi trên đề, "" nếu bài không làm trên web
  text: string;
  accepted: string[];
  wrong: number;
  total: number;
  names: string[];
  // Các đáp án sai nhiều em cùng chọn, nhiều nhất lên trước
  mistakes: { answer: string; count: number }[];
};

const MAX_TEXT = 200;

// Dòng chữ đứng quanh ô trả lời của từng câu
function questionTexts(sheet: Sheet) {
  const texts: string[] = [];
  let before = "";
  for (const block of placeQuestions(sheet)) {
    const cells = Array.isArray(block) ? block.flat() : [block];
    for (const { text, start } of cells) {
      let index = start;
      for (const line of text.replace(/<\/?[bus]>/g, "").split("\n")) {
        const slots = line.split(SLOT).length - 1;
        const shown = line.replaceAll(SLOT, " ____ ").replace(/\s+/g, " ");
        for (let i = 0; i < slots; i++) {
          // Ô trắc nghiệm đứng một mình thì câu hỏi nằm ở dòng trên
          const alone = !/[\p{L}\p{N}]/u.test(line.replaceAll(SLOT, ""));
          texts[index++] = (alone ? before : shown).trim().slice(0, MAX_TEXT);
        }
        if (slots === 0 && line.trim()) before = line;
      }
    }
  }
  return texts;
}

// Các câu nhiều em làm sai nhất. Câu không chấm đúng sai (tra nghĩa) thì bỏ qua.
export function hardQuestions(
  work: { questions: Question[]; sheet: Sheet | null },
  submissions: Pick<Submission, "student_id" | "answers" | "results">[],
  answerKey: string[][],
  nameOf: (studentId: string) => string | undefined,
): HardQuestion[] {
  const texts = work.sheet ? questionTexts(work.sheet) : [];
  return work.questions
    .map(({ section, label }, index) => {
      const graded = submissions.filter(
        ({ results }) => typeof results?.[index] === "boolean",
      );
      const missed = graded.filter(({ results }) => !results![index]);
      const counts = new Map<string, number>();
      for (const { answers } of missed) {
        const answer = answers?.[index]?.trim() || "(bỏ trống)";
        counts.set(answer, (counts.get(answer) ?? 0) + 1);
      }
      return {
        index,
        label: section ? `${section}, câu ${label}` : `Câu ${label}`,
        text: texts[index] ?? "",
        accepted: answerKey[index] ?? [],
        wrong: missed.length,
        total: graded.length,
        names: missed.flatMap(({ student_id }) => nameOf(student_id) ?? []),
        mistakes: [...counts]
          .map(([answer, count]) => ({ answer, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 3),
      };
    })
    .filter(({ wrong }) => wrong > 0)
    .sort((a, b) => b.wrong / b.total - a.wrong / a.total || a.index - b.index);
}
