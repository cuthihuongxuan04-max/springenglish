"use server";

import { requireArea } from "@/lib/auth";
import { HOMEWORK_BUCKET } from "@/lib/homework";
import {
  isQuestionLesson,
  MAX_NOTES,
  signPaths,
  type LessonContent,
} from "@/lib/speaking";
import {
  askForIdeas,
  ideasEnabled,
  type IdeaGroup,
} from "@/lib/speaking-ideas";
import { createAdminClient } from "@/lib/supabase/admin";

// Không làm mới trang ở đây, để không ngắt video đang luyện
export async function saveRecording(
  lessonId: string,
  sentence: number,
  path: string
): Promise<{ error?: string; oldPath?: string }> {
  const { supabase } = await requireArea("student");
  const { data, error } = await supabase.rpc("save_recording", {
    p_lesson_id: lessonId,
    p_sentence: sentence,
    p_path: path,
  });
  if (error) {
    return {
      error: error.message.includes("INVALID_SENTENCE")
        ? "Giáo viên vừa đổi bài này. Em tải lại trang nhé."
        : "Không lưu được câu này, em thử lại nhé.",
    };
  }
  return { oldPath: data ?? undefined };
}

// Không làm mới trang, vì học sinh đang gõ hoặc đang quay video
export async function saveNotes(
  lessonId: string,
  index: number,
  notes: string
): Promise<{ error?: string }> {
  const { supabase } = await requireArea("student");
  const { error } = await supabase.rpc("save_speaking_notes", {
    p_lesson_id: lessonId,
    p_question: index,
    p_notes: notes,
  });
  return error ? { error: "Chưa lưu được nháp." } : {};
}

// Có notes thì AI gợi ý tiếp từ nháp của em. Không có thì là gợi ý mới: mỗi câu hỏi
// chỉ hỏi AI một lần rồi lưu lại cho cả lớp dùng chung, để đỡ tốn tiền.
export async function suggestIdeas(
  lessonId: string,
  index: number,
  notes?: string
): Promise<{ error?: string; groups?: IdeaGroup[] }> {
  const { supabase, userId } = await requireArea("student");
  const admin = createAdminClient();
  if (!admin || !ideasEnabled()) return { error: "Web chưa bật AI." };

  // Đọc bằng quyền của học sinh: chỉ thấy bài của lớp mình
  const { data: lesson } = await supabase
    .from("lessons")
    .select("video_id, video_path, sentences")
    .eq("id", String(lessonId))
    .maybeSingle()
    .overrideTypes<LessonContent, { merge: false }>();
  const question =
    lesson && isQuestionLesson(lesson) ? lesson.sentences[index] : undefined;
  if (!question) {
    return { error: "Giáo viên vừa đổi bài này. Em tải lại trang nhé." };
  }

  // Giáo viên sửa câu hỏi thì gợi ý cũ không dùng nữa
  const source = JSON.stringify([
    question.part,
    question.text,
    question.image ?? null,
  ]);
  const draft =
    typeof notes === "string" ? notes.trim().slice(0, MAX_NOTES) : "";
  if (!draft) {
    const { data: saved } = await admin
      .from("speaking_ideas")
      .select("source, ideas")
      .eq("lesson_id", lessonId)
      .eq("question", index)
      .maybeSingle();
    if (saved?.source === source) return { groups: saved.ideas };
  }

  const { data: allowed, error: limitError } = await admin.rpc(
    "use_speaking_ai",
    { p_student_id: userId }
  );
  if (limitError) {
    console.error("Không đếm được lượt dùng AI:", limitError.message);
    return { error: "AI đang bận, em thử lại sau ít phút nhé." };
  }
  if (!allowed) {
    return { error: "Hôm nay em đã dùng hết lượt hỏi AI, mai em thử lại nhé." };
  }

  try {
    const pictures = await signPaths(
      supabase,
      HOMEWORK_BUCKET,
      question.image ? [question.image] : []
    );
    const groups = await askForIdeas(question, {
      pictureUrl: question.image && pictures.get(question.image),
      notes: draft,
    });
    if (!draft) {
      const { error } = await admin.from("speaking_ideas").upsert({
        lesson_id: lessonId,
        question: index,
        source,
        ideas: groups,
      });
      if (error) console.error("Không lưu được gợi ý:", error.message);
    }
    return { groups };
  } catch (error) {
    console.error("Không lấy được gợi ý từ AI:", error);
    return { error: "AI đang bận, em thử lại sau ít phút nhé." };
  }
}
