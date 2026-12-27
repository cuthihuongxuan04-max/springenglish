import {
  isUnfinished,
  skillLabels,
  submissionStatus,
  type SubmissionSummary,
} from "./homework";
import type { ClassVocabSet, VocabProgress } from "./vocab";
import {
  commentStatus,
  countRedo,
  feedbackBySentence,
  lessonType,
  lessonTypeLabels,
  nextRedoDue,
  speakingStatus,
  type LessonContent,
  type SpeakingComment,
} from "./speaking";

export type HomeworkRow = {
  id: string;
  title: string;
  skill: string;
  due_at: string;
  submissions: SubmissionSummary[];
};
export type SpeakingRow = LessonContent & {
  id: string;
  title: string;
  due_at: string;
  recordings: { sentence: number; saved_at: string }[];
  speaking_comments: SpeakingComment[];
};

// dueAt null: cô bảo quay lại nhưng không đặt hạn
export type TodoItem = {
  id: string;
  kind: "homework" | "speaking" | "vocab";
  title: string;
  label: string;
  dueAt: string | null;
  overdue: boolean;
  status: string;
};

export const homeworkLeft = ([submission]: HomeworkRow["submissions"]) =>
  !submission || isUnfinished(submission) || Boolean(submission.returned_at);

export const speakingLeft = (lesson: SpeakingRow) =>
  lesson.recordings.length < lesson.sentences.length ||
  countRedo(lesson.speaking_comments, lesson.recordings) > 0;

// Bộ từ có hạn mà em chưa ôn hết
export function vocabLeft(sets: ClassVocabSet[], progress: VocabProgress[]) {
  return sets.flatMap((set) => {
    const own = progress.find(({ set_id }) => set_id === set.id);
    return set.due_at && own && own.studied < own.total
      ? [{ ...set, studied: own.studied, total: own.total }]
      : [];
  });
}

const time = (value: string | null) => (value ? new Date(value).getTime() : 0);
const isPast = (value: string | null) =>
  value !== null && time(value) < Date.now();

// Bài em còn phải làm. overdue: mới quá hạn lên trước. upcoming: gần hạn lên trước.
export function todoItems(
  homework: HomeworkRow[],
  lessons: SpeakingRow[],
  vocab: ReturnType<typeof vocabLeft> = [],
) {
  const items: TodoItem[] = [
    ...homework
      .filter((item) => homeworkLeft(item.submissions))
      .map((item) => ({
        id: item.id,
        kind: "homework" as const,
        title: item.title,
        label: `Bài tập, ${skillLabels[item.skill]}`,
        // Bài được trả để sửa thì hạn cũ không còn ý nghĩa
        dueAt: item.submissions[0]?.returned_at ? null : item.due_at,
        overdue: !item.submissions[0]?.returned_at && isPast(item.due_at),
        status: submissionStatus(item.due_at, item.submissions[0]),
      })),
    ...lessons.filter(speakingLeft).map((lesson) => {
      const { recordings, sentences, speaking_comments: comments } = lesson;
      const dueAt =
        recordings.length < sentences.length
          ? lesson.due_at
          : nextRedoDue(feedbackBySentence(comments, recordings));
      return {
        id: lesson.id,
        kind: "speaking" as const,
        title: lesson.title,
        label: `Luyện nói, ${lessonTypeLabels[lessonType(lesson)]}`,
        dueAt,
        overdue: isPast(dueAt),
        status:
          speakingStatus(lesson.due_at, recordings.length, sentences.length) +
          commentStatus(comments, recordings),
      };
    }),
    ...vocab.map((set) => ({
      id: set.id,
      kind: "vocab" as const,
      title: set.title,
      label: "Học từ vựng",
      dueAt: set.due_at,
      overdue: isPast(set.due_at),
      status: `Đã học ${set.studied}/${set.total} từ`,
    })),
  ];
  return {
    overdue: items
      .filter((item) => item.overdue)
      .sort((a, b) => time(b.dueAt) - time(a.dueAt)),
    upcoming: items
      .filter((item) => !item.overdue)
      .sort((a, b) => time(a.dueAt) - time(b.dueAt)),
  };
}

// Bài còn phải làm lên trước, gần hạn ở trên. Bài đã xong xuống dưới, mới nhất ở trên.
export function sortByLeft<T extends { due_at: string }>(
  items: T[],
  isLeft: (item: T) => boolean,
) {
  const byDue = (a: T, b: T) => time(a.due_at) - time(b.due_at);
  return [
    ...items.filter(isLeft).sort(byDue),
    ...items.filter((item) => !isLeft(item)).sort((a, b) => byDue(b, a)),
  ];
}

// Chưa làm là cam, quá hạn hoặc phải làm lại là đỏ, xong rồi là xanh
export function statusColor(left: boolean, urgent: boolean) {
  if (!left) return "text-accent-dark";
  return urgent ? "font-medium text-red-600" : "font-medium text-orange-700";
}
