"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { fromInputTime } from "@/lib/dates";
import {
  feedbackNotes,
  notifyFeedback,
  notifyStudents,
  type EmailResult,
} from "@/lib/notify";
import {
  answerLabel,
  NEEDS_REDO,
  ratingLabels,
  type LessonContent,
  type Question,
} from "@/lib/speaking";
import { aiGradingEnabled } from "@/lib/homework-ai";
import { splitCues } from "@/lib/subtitle-ai";
import { timeSentences, youTubeId, type Sentence } from "@/lib/subtitles";

type LessonInput = {
  lessonId: string | null;
  classId: string;
  title: string;
  // Giờ Việt Nam, dạng "2026-12-24T20:00"
  due: string;
} & (
  | { video: { link: string } | { path: string }; sentences: Sentence[] }
  // Bài trả lời câu hỏi không có video
  | { video: null; sentences: Question[] }
);

export async function saveLesson(input: LessonInput): Promise<{
  error?: string;
  id?: string;
  email?: EmailResult;
}> {
  const { supabase } = await requireArea("teacher");
  const title = String(input.title).trim();
  const { video } = input;
  const videoId = video && "link" in video ? youTubeId(String(video.link)) : null;
  const videoPath = video && "path" in video ? String(video.path) : null;
  if (!title || title.length > 200) {
    return { error: "Tên bài cần có từ 1 đến 200 ký tự." };
  }
  if (video && !videoId && !videoPath) {
    return { error: "Link YouTube không đúng." };
  }
  const dueAt = fromInputTime(String(input.due));
  if (Number.isNaN(dueAt.getTime())) {
    return { error: "Bạn chưa chọn hạn nộp." };
  }
  // Sửa bài cũ thì hạn đã qua vẫn được giữ
  if (!input.lessonId && dueAt.getTime() < Date.now()) {
    return { error: "Hạn nộp phải sau thời điểm hiện tại." };
  }

  const { data, error } = await supabase.rpc("save_lesson", {
    p_lesson_id: input.lessonId,
    p_class_id: input.classId,
    p_title: title,
    p_video_id: videoId,
    p_video_path: videoPath,
    p_sentences: input.sentences,
    p_due_at: dueAt.toISOString(),
  });
  if (error) {
    if (error.message.includes("HAS_RECORDINGS")) {
      return {
        error: "Đã có học sinh nộp bài nói nên không thêm bớt được câu, chỉ sửa được nội dung từng câu.",
      };
    }
    if (error.message.includes("INVALID_SENTENCES")) {
      return {
        error:
          video === null
            ? "Mỗi câu hỏi cần có chữ, dạng mô tả tranh cần có tranh."
            : "Mỗi câu cần có chữ, và giờ kết thúc phải sau giờ bắt đầu.",
      };
    }
    return { error: "Không lưu được bài, vui lòng thử lại." };
  }

  revalidatePath("/teacher/lessons", "layout");
  if (input.lessonId) return { id: data };
  const email = await notifyStudents(supabase, input.classId, {
    kind: "Luyện nói",
    title,
    dueAt: dueAt.toISOString(),
    path: `/student/speaking/${data}`,
  });
  return { id: data, email };
}

const MAX_CUES = 1500;
const MAX_SUBTITLE_LENGTH = 40_000;

// AI ghép các dòng phụ đề thành câu trọn ý, dài vừa đủ để học sinh nói lại
export async function splitSentences(
  cues: Sentence[],
): Promise<{ error?: string; sentences?: Sentence[] }> {
  await requireArea("teacher");
  if (!aiGradingEnabled()) return { error: "Web chưa cài AI." };
  const lines = cues.slice(0, MAX_CUES + 1).map(({ text, start, end }) => ({
    text: String(text),
    start: Number(start),
    end: Number(end),
  }));
  if (
    lines.length === 0 ||
    lines.length > MAX_CUES ||
    lines.reduce((sum, { text }) => sum + text.length, 0) > MAX_SUBTITLE_LENGTH
  ) {
    return { error: "Phụ đề dài quá, bạn chia video thành nhiều phần nhé." };
  }
  try {
    const sentences = timeSentences(lines, await splitCues(lines));
    if (sentences) return { sentences };
  } catch (error) {
    console.error("AI không tách được câu:", error);
  }
  return { error: "AI chưa tách được câu, bạn thử lại sau ít phút nhé." };
}

// Form có mỗi câu một bộ sentence, path, comment, rating theo cùng thứ tự
export async function saveSpeakingComments(
  formData: FormData
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const lessonId = String(formData.get("lessonId") ?? "");
  const studentId = String(formData.get("studentId") ?? "");
  const [paths, comments, ratings] = ["path", "comment", "rating"].map((name) =>
    formData.getAll(name).map(String)
  );
  const answers = formData.getAll("sentence").map((sentence, index) => ({
    sentence: Number(sentence),
    path: paths[index] ?? "",
    comment: (comments[index] ?? "").trim(),
    rating: ratings[index] || null,
  }));
  if (answers.some(({ comment }) => comment.length > 5000)) {
    return { error: "Mỗi nhận xét dài tối đa 5000 ký tự." };
  }
  if (
    answers.some(({ rating }) => rating && !Object.hasOwn(ratingLabels, rating))
  ) {
    return { error: "Mức điểm không đúng, bạn chọn lại nhé." };
  }
  // Một hạn chung cho mọi câu em phải quay lại
  let redoDue: string | null = null;
  if (answers.some(({ rating }) => rating === NEEDS_REDO)) {
    const due = fromInputTime(String(formData.get("redoDue") ?? ""));
    if (Number.isNaN(due.getTime())) {
      return { error: "Bạn chưa chọn hạn quay lại video." };
    }
    redoDue = due.toISOString();
  }

  const { data, error } = await supabase.rpc("save_speaking_comments", {
    p_lesson_id: lessonId,
    p_student_id: studentId,
    p_answers: answers,
    p_redo_due_at: redoDue,
  });
  if (error?.message.includes("REDO_DUE_PAST")) {
    return { error: "Hạn quay lại phải sau thời điểm hiện tại." };
  }
  if (error) {
    return {
      error: error.message.includes("RECORDING_CHANGED")
        ? "Học sinh vừa quay lại một câu bạn đang nhận xét. Bạn chép lại lời nhận xét, tải lại trang để xem video mới rồi gửi nhé."
        : "Không lưu được nhận xét, vui lòng thử lại.",
    };
  }
  const changed: number[] = data;
  revalidatePath("/teacher/lessons", "layout");
  if (changed.length === 0) {
    return { success: "Đã lưu. Không có nhận xét mới nên không gửi email." };
  }

  const { data: lesson } = await supabase
    .from("lessons")
    .select("class_id, title, video_id, video_path, sentences")
    .eq("id", lessonId)
    .maybeSingle()
    .overrideTypes<
      LessonContent & { class_id: string; title: string },
      { merge: false }
    >();
  if (!lesson) return { success: feedbackNotes.failed };
  const email = await notifyFeedback(
    supabase,
    studentId,
    { id: lessonId, classId: lesson.class_id, title: lesson.title },
    answers
      .filter(({ sentence }) => changed.includes(sentence))
      .map(({ sentence, comment, rating }) => ({
        label: answerLabel(lesson, sentence),
        text: lesson.sentences[sentence].text,
        comment,
        rating,
      })),
    redoDue
  );
  return { success: feedbackNotes[email] };
}

export async function deleteLesson(
  lessonId: string
): Promise<{ error?: string }> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("delete_lesson", {
    p_lesson_id: lessonId,
  });
  if (error) {
    return {
      error: error.message.includes("HAS_RECORDINGS")
        ? "Đã có học sinh nộp bài nói nên không xóa được."
        : "Không xóa được bài, vui lòng thử lại.",
    };
  }
  revalidatePath("/teacher/lessons");
  return {};
}
