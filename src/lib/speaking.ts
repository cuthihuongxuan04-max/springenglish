import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sentence } from "@/lib/subtitles";

export const RECORDINGS_BUCKET = "recordings";
export const VIDEOS_BUCKET = "videos";

export type Recording = { student_id: string; sentence: number; path: string };

export function speakingStatus(dueAt: string, spoken: number, total: number) {
  const overdue = spoken < total && new Date(dueAt).getTime() < Date.now();
  return `Đã nói ${spoken}/${total} câu${overdue ? ", quá hạn" : ""}`;
}

// prepSeconds: số giây chuẩn bị trước khi nói, 0 là không có
export const questionParts = {
  ielts1: { label: "IELTS Speaking Part 1", prepSeconds: 0 },
  ielts2: { label: "IELTS Speaking Part 2", prepSeconds: 60 },
  ielts3: { label: "IELTS Speaking Part 3", prepSeconds: 0 },
  picture: { label: "Mô tả tranh", prepSeconds: 0 },
} as const;

export type QuestionPart = keyof typeof questionParts;
// image là đường dẫn trong kho bài tập, chỉ có ở dạng mô tả tranh
export type Question = { part: QuestionPart; text: string; image?: string };

// Bài có video (YouTube hoặc tải lên) là shadowing, không có video là trả lời câu hỏi
export type LessonContent =
  | { video_id: string; video_path: null; sentences: Sentence[] }
  | { video_id: null; video_path: string; sentences: Sentence[] }
  | { video_id: null; video_path: null; sentences: Question[] };
type QuestionLesson = Extract<LessonContent, { sentences: Question[] }>;

export function isQuestionLesson<T extends LessonContent>(
  lesson: T,
): lesson is T & QuestionLesson {
  return lesson.video_id === null && lesson.video_path === null;
}

export function answerLabel(lesson: LessonContent, index: number) {
  return `${isQuestionLesson(lesson) ? "Question" : "Câu"} ${index + 1}`;
}

// url là video vừa chọn từ máy, chưa tải lên
export type VideoSource =
  { youTubeId: string } | { path: string } | { url: string };

export function videoSource(
  lesson: Exclude<LessonContent, QuestionLesson>,
): VideoSource {
  return lesson.video_id === null
    ? { path: lesson.video_path }
    : { youTubeId: lesson.video_id };
}

// Hai phần của mục Luyện nói. Bài mô tả tranh nằm trong Speaking IELTS.
export const lessonTypeLabels = {
  shadowing: "Shadowing",
  ielts: "Speaking IELTS",
};
type LessonType = keyof typeof lessonTypeLabels;

export function lessonType(lesson: LessonContent): LessonType {
  return isQuestionLesson(lesson) ? "ielts" : "shadowing";
}

export function parseLessonType(value: unknown): LessonType | undefined {
  return value === "shadowing" || value === "ielts" ? value : undefined;
}

export function countLessonTypes(lessons: LessonContent[]) {
  const ielts = lessons.filter(isQuestionLesson).length;
  return { shadowing: lessons.length - ielts, ielts };
}

export function picturePaths(lesson: LessonContent): string[] {
  return isQuestionLesson(lesson)
    ? lesson.sentences.flatMap((item) => item.image ?? [])
    : [];
}

// Kho file là riêng tư nên mỗi lần mở trang phải tạo link tạm (3 giờ)
export async function signPaths(
  supabase: SupabaseClient,
  bucket: string,
  paths: string[],
): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrls(paths, 3 * 60 * 60);
  return new Map(
    data?.flatMap((item) =>
      item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [],
    ),
  );
}

export function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes > 0 && `${minutes} phút`, rest > 0 && `${rest} giây`]
    .filter(Boolean)
    .join(" ");
}

// Mức điểm giáo viên chấm cho bài nói, từ cao xuống thấp
export const ratingLabels: Record<string, string> = {
  very_good: "Very Good",
  good: "Good",
  fair: "Fair",
  needs_improvement: "Needs Improvement",
};

// Câu bị chấm mức này thì học sinh phải quay lại
export const NEEDS_REDO = "needs_improvement";

export type SpeakingComment = {
  sentence: number;
  comment: string;
  rating: string | null;
  redo_due_at: string | null;
  updated_at: string;
};
type Take = { sentence: number; saved_at: string };

// retaken: học sinh đã quay bản mới sau khi được nhận xét
// late: đã qua hạn quay lại mà chưa quay, hoặc quay sau hạn
export type Feedback = {
  comment: string;
  rating: string | null;
  retaken: boolean;
  redo: boolean;
  redoDue: string | null;
  late: boolean;
};

export function feedbackBySentence(
  comments: SpeakingComment[],
  takes: Take[],
): Record<number, Feedback> {
  return Object.fromEntries(
    comments.map(({ sentence, comment, rating, redo_due_at, updated_at }) => {
      const take = takes.find((item) => item.sentence === sentence);
      const retaken =
        take !== undefined && new Date(take.saved_at) > new Date(updated_at);
      const doneAt = retaken ? new Date(take.saved_at) : new Date();
      return [
        sentence,
        {
          comment,
          rating,
          retaken,
          redo: rating === NEEDS_REDO && !retaken,
          redoDue: redo_due_at,
          late: redo_due_at !== null && doneAt > new Date(redo_due_at),
        },
      ];
    }),
  );
}

// Những em đang chờ nhận xét: chưa được nhận xét câu nào, hoặc vừa quay lại sau nhận xét
export function waitingSpeakers(lesson: {
  recordings: ({ student_id: string } & Take)[];
  speaking_comments: ({ student_id: string } & SpeakingComment)[];
}) {
  const spoken = new Set(lesson.recordings.map((item) => item.student_id));
  return [...spoken].filter((id) => {
    const own = (item: { student_id: string }) => item.student_id === id;
    const feedback = Object.values(
      feedbackBySentence(
        lesson.speaking_comments.filter(own),
        lesson.recordings.filter(own),
      ),
    );
    return feedback.length === 0 || feedback.some((item) => item.retaken);
  });
}

export function countRedo(comments: SpeakingComment[], takes: Take[]) {
  return Object.values(feedbackBySentence(comments, takes)).filter(
    ({ redo }) => redo,
  ).length;
}

// Hạn quay lại gần nhất trong các câu em còn phải quay lại
export function nextRedoDue(feedback: Record<number, Feedback>) {
  return (
    Object.values(feedback)
      .flatMap(({ redo, redoDue }) => (redo && redoDue ? [redoDue] : []))
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0] ?? null
  );
}

// Phần viết thêm sau trạng thái bài nói trong danh sách
export function commentStatus(comments: SpeakingComment[], takes: Take[]) {
  if (comments.length === 0) return "";
  const feedback = Object.values(feedbackBySentence(comments, takes));
  const redo = feedback.filter((item) => item.redo);
  if (redo.length > 0) {
    return `, cần quay lại ${redo.length} câu${redo.some((item) => item.late) ? ", đã quá hạn quay lại" : ""}`;
  }
  const retaken = feedback.filter((item) => item.retaken);
  if (retaken.length === 0) return ", đã nhận xét";
  return `, đã quay lại${retaken.some((item) => item.late) ? " trễ hạn" : ""}, chờ nhận xét`;
}

// Nháp ý tưởng của học sinh cho từng câu hỏi
export type SpeakingNote = { question: number; notes: string };
export const MAX_NOTES = 3000;
