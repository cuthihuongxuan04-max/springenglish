import type { SupabaseClient } from "@supabase/supabase-js";

import type { EssayMark, EssayVersion } from "./essay";

export const HOMEWORK_BUCKET = "homework";

export const skillLabels: Record<string, string> = {
  listening: "Nghe",
  speaking: "Nói",
  reading: "Đọc",
  writing: "Viết",
  vocabulary: "Từ vựng",
  mixed: "Nghe + Đọc",
  other: "Khác",
};

export const stageLabels: Record<string, string> = {
  pre: "Pre-class",
  in: "In-class",
  post: "Post-class",
};

// Phần được chọn trong địa chỉ trang, bỏ qua giá trị lạ
export function parseStage(value: unknown) {
  return typeof value === "string" && Object.hasOwn(stageLabels, value)
    ? value
    : undefined;
}

export function countStages(items: { stage: string }[]) {
  const counts: Record<string, number> = {};
  for (const { stage } of items) counts[stage] = (counts[stage] ?? 0) + 1;
  return counts;
}

export type StoredFile = { path: string; name: string };
export type LinkedFile = { name: string; url: string | null };

// Do database tính (private.homework_state). script, overdue: bài nghe dưới 70% mà em chưa
// điền lại script hoặc chưa xem hết lời giải, nên chưa tính là hoàn thành.
export type HomeworkState = "done" | "late" | "script" | "overdue";
export const isUnfinished = (submission?: { homework_state: HomeworkState }) =>
  submission?.homework_state === "script" ||
  submission?.homework_state === "overdue";

export type Submission = {
  id: string;
  student_id: string;
  content: string;
  files: StoredFile[];
  submitted_at: string;
  score: number | null;
  feedback: string;
  graded_at: string | null;
  answers: string[] | null;
  results: (boolean | null)[] | null;
  homework_state: HomeworkState;
  // Chỗ giáo viên chữa trên bài viết. returned_at: đã trả bài, chờ em sửa lại.
  essay_marks: EssayMark[];
  returned_at: string | null;
  revised_at: string | null;
  essay_versions: EssayVersion[];
};

export type SubmissionSummary = Pick<
  Submission,
  "submitted_at" | "score" | "graded_at" | "homework_state" | "returned_at"
>;

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function submissionStatus(
  dueAt: string,
  submission: SubmissionSummary | null | undefined,
) {
  if (!submission) {
    return new Date(dueAt).getTime() < Date.now()
      ? "Quá hạn, chưa nộp"
      : "Chưa nộp";
  }
  const late = new Date(submission.submitted_at) > new Date(dueAt);
  const submitted = late
    ? "Nộp muộn"
    : submission.homework_state === "late"
      ? "Hoàn thành muộn"
      : "Đã nộp";
  if (submission.returned_at) return `${submitted}, đã chữa, chờ sửa lại`;
  return submission.graded_at
    ? `${submitted}, điểm ${submission.score?.toLocaleString("vi-VN")}/10${
        isUnfinished(submission) ? ", chưa hoàn thành" : ""
      }`
    : `${submitted}, chờ chấm`;
}

export function parseFiles(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export const isAudio = ({ path }: Pick<StoredFile, "path">) =>
  /\.(mp3|m4a|aac|wav)$/i.test(path);

export const isImage = ({ path }: Pick<StoredFile, "path">) =>
  /\.(jpe?g|png|webp)$/i.test(path);

// Kho file là riêng tư nên mỗi lần mở trang phải tạo link tạm (3 giờ, đủ làm một bài nghe)
export async function linkFiles(
  supabase: SupabaseClient,
  files: StoredFile[],
): Promise<Map<string, LinkedFile>> {
  const linked = new Map<string, LinkedFile>();
  if (files.length === 0) return linked;

  const { data } = await supabase.storage
    .from(HOMEWORK_BUCKET)
    .createSignedUrls(
      files.map((file) => file.path),
      3 * 60 * 60,
    );
  const urls = new Map(data?.map((item) => [item.path, item.signedUrl]));

  for (const { path, name } of files) {
    const url = urls.get(path) ?? null;
    // Ảnh, audio thì mở ngay, file Word/PDF thì tải về đúng tên gốc
    const opens = isImage({ path }) || isAudio({ path });
    linked.set(path, {
      name,
      url: url && !opens ? `${url}&download=${encodeURIComponent(name)}` : url,
    });
  }
  return linked;
}

// Tính điểm và viết nhận xét từ số câu; trả về null nếu số câu không hợp lý
export function gradeFromCounts(total: number, correct: number, blank: number) {
  const valid =
    [total, correct, blank].every((n) => Number.isInteger(n) && n >= 0) &&
    total > 0 &&
    correct + blank <= total;
  if (!valid) return null;

  // Còn sai thì không làm tròn lên thành 100%
  const percent =
    correct === total ? 100 : Math.min(99, Math.round((correct / total) * 100));
  const completeness =
    blank === 0
      ? "Làm bài đầy đủ"
      : `Làm ${total - blank}/${total} câu, bỏ trống ${blank} câu`;
  return {
    score: Math.round((correct / total) * 100) / 10,
    feedback: `${completeness}, chính xác ${percent}% (đúng ${correct}/${total} câu).`,
  };
}

export type AiItem = {
  label: string;
  student: string;
  answer: string;
  verdict: "right" | "partial" | "wrong" | "blank";
  note: string;
};
// Kết quả AI chấm thử, chờ giáo viên xem lại
export type AiGrade = { items: AiItem[]; score: number; feedback: string };

const MAX_FEEDBACK = 5000;

// Điểm luôn do web tự cộng từ từng câu, không lấy điểm AI tự nghĩ ra, trừ bài viết tự do.
// showAnswers: chỉ ghi đáp án vào nhận xét khi đã hết hạn nộp, tránh lộ cho bạn chưa làm.
export function buildAiGrade(
  {
    items,
    score,
    comment,
  }: { items: AiItem[]; score: number; comment: string },
  showAnswers: boolean,
): AiGrade {
  if (items.length === 0) {
    const safe = Math.min(10, Math.max(0, Number(score) || 0));
    return {
      items,
      score: Math.round(safe * 10) / 10,
      feedback: comment.trim().slice(0, MAX_FEEDBACK),
    };
  }
  const count = (verdict: AiItem["verdict"]) =>
    items.filter((item) => item.verdict === verdict).length;
  const right = count("right");
  const partial = count("partial");
  const summary = gradeFromCounts(items.length, right, count("blank"))!;
  const review = items.filter((item) => item.verdict !== "right");
  // "3" thành "Câu 3", còn "Bài 2, câu 3" thì giữ nguyên
  const nameOf = ({ label }: AiItem) =>
    /^\d/.test(label) ? `Câu ${label}` : label;
  const lines = [
    `${summary.feedback}${partial > 0 ? ` Đúng một phần ${partial} câu.` : ""}`,
    comment.trim(),
  ];
  if (review.length > 0 && showAnswers) {
    lines.push(
      "Các câu cần xem lại:",
      ...review.map(
        (item) =>
          `${nameOf(item)}: ${[item.answer, item.note].filter(Boolean).join(". ")}`,
      ),
    );
  } else if (review.length > 0) {
    lines.push(`Các câu cần xem lại: ${review.map(nameOf).join("; ")}.`);
  }
  return {
    items,
    score: Math.round(((right + partial / 2) / items.length) * 100) / 10,
    feedback: lines.filter(Boolean).join("\n").slice(0, MAX_FEEDBACK),
  };
}
