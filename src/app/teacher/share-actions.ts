"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import type { Question } from "@/lib/answer-key";
import { requireArea } from "@/lib/auth";
import { fromInputTime } from "@/lib/dates";
import type { SavedGuide } from "@/lib/guide";
import { HOMEWORK_BUCKET, stageLabels, type StoredFile } from "@/lib/homework";
import { emailNotes, notifyStudents } from "@/lib/notify";
import {
  isQuestionLesson,
  VIDEOS_BUCKET,
  type LessonContent,
} from "@/lib/speaking";
import type { Sheet } from "@/lib/worksheet";

type Session = Awaited<ReturnType<typeof requireArea>>;
type Target = { supabase: Session["supabase"]; classId: string; dueAt: string };
type Copied =
  | {
      id: string;
      title: string;
      kind: string;
      path: string;
      email: boolean;
      note?: string;
    }
  | { error: string };

// Mỗi lớp chỉ mở được file trong thư mục của lớp mình, nên file cũng phải chép sang.
// Chép dở mà hỏng thì undo() dọn những file đã chép.
function fileCopier({ supabase, classId }: Target) {
  const copied: { bucket: string; path: string }[] = [];
  return {
    async copy(bucket: string, from: string) {
      const folder =
        bucket === HOMEWORK_BUCKET ? `${classId}/assignment` : classId;
      const path = `${folder}/${crypto.randomUUID()}.${from.split(".").pop()}`;
      const { error } = await supabase.storage.from(bucket).copy(from, path);
      if (error) throw error;
      copied.push({ bucket, path });
      return path;
    },
    async undo() {
      for (const { bucket, path } of copied) {
        await supabase.storage.from(bucket).remove([path]);
      }
    },
  };
}

type AssignmentRow = {
  title: string;
  instructions: string;
  skill: string;
  stage: string;
  files: StoredFile[];
  questions: Question[];
  sheet: Sheet | null;
};

async function copyHomework(target: Target, id: string): Promise<Copied> {
  const { supabase, classId, dueAt } = target;
  const [{ data: work }, { data: key }, { data: aiKey }, { data: guide }] =
    await Promise.all([
      supabase
        .from("assignments")
        .select("title, instructions, skill, stage, files, questions, sheet")
        .eq("id", id)
        .maybeSingle()
        .overrideTypes<AssignmentRow, { merge: false }>(),
      supabase
        .from("assignment_keys")
        .select("answers")
        .eq("assignment_id", id)
        .maybeSingle()
        .overrideTypes<{ answers: string[][] }, { merge: false }>(),
      supabase
        .from("assignment_ai_keys")
        .select("content")
        .eq("assignment_id", id)
        .maybeSingle()
        .overrideTypes<{ content: string }, { merge: false }>(),
      supabase
        .from("assignment_guides")
        .select("script, items, ready")
        .eq("assignment_id", id)
        .maybeSingle()
        .overrideTypes<
          Pick<SavedGuide, "script" | "items" | "ready">,
          { merge: false }
        >(),
    ]);
  if (!work || (work.questions.length > 0 && !key)) {
    return { error: "Không mở được bài này, vui lòng thử lại." };
  }

  const files = fileCopier(target);
  try {
    const moved = new Map<string, string>();
    for (const { path } of work.files) {
      moved.set(path, await files.copy(HOMEWORK_BUCKET, path));
    }
    const { data: newId, error } = await supabase.rpc("create_assignment", {
      p_class_id: classId,
      p_title: work.title,
      p_instructions: work.instructions,
      p_skill: work.skill,
      p_due_at: dueAt,
      p_files: work.files.map(({ path, name }) => ({
        path: moved.get(path),
        name,
      })),
      p_key: work.questions.map(({ section, label }, index) => ({
        section,
        label,
        accepted: key?.answers[index] ?? [],
      })),
      p_stage: work.stage,
      p_sheet: work.sheet && {
        ...work.sheet,
        ...(work.sheet.exercises && {
          exercises: work.sheet.exercises.map((exercise) => ({
            ...exercise,
            ...(exercise.audio && { audio: moved.get(exercise.audio) }),
          })),
        }),
      },
    });
    if (error) throw error;

    // Bài đã giao rồi, chép thiếu phần này thì chỉ báo lại
    const extras = await Promise.all([
      aiKey &&
        supabase.rpc("save_ai_key", {
          p_assignment_id: newId,
          p_content: aiKey.content,
        }),
      guide &&
        supabase.rpc("save_guide", {
          p_assignment_id: newId,
          p_script: guide.script,
          p_items: guide.items,
          p_ready: guide.ready,
        }),
    ]);
    return {
      id: newId,
      title: work.title,
      kind: stageLabels[work.stage],
      path: `/student/homework/${newId}`,
      // Bài In-class làm ngay trên lớp nên không cần gửi email
      email: work.stage !== "in",
      note: extras.some((item) => item?.error)
        ? " Lời giải chưa chép sang được, bạn thêm lại ở bài mới nhé."
        : undefined,
    };
  } catch (error) {
    console.error("Không chép được bài tập sang lớp khác:", error);
    await files.undo();
    return { error: "Không giao được bài sang lớp đó, vui lòng thử lại." };
  }
}

async function copyLesson(target: Target, id: string): Promise<Copied> {
  const { supabase, classId, dueAt } = target;
  const { data: lesson } = await supabase
    .from("lessons")
    .select("title, video_id, video_path, sentences")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<LessonContent & { title: string }, { merge: false }>();
  if (!lesson) return { error: "Không mở được bài này, vui lòng thử lại." };

  const files = fileCopier(target);
  try {
    let sentences: object[] = lesson.sentences;
    if (isQuestionLesson(lesson)) {
      sentences = [];
      for (const question of lesson.sentences) {
        sentences.push(
          question.image
            ? {
                ...question,
                image: await files.copy(HOMEWORK_BUCKET, question.image),
              }
            : question,
        );
      }
    }
    const { data: newId, error } = await supabase.rpc("save_lesson", {
      p_lesson_id: null,
      p_class_id: classId,
      p_title: lesson.title,
      p_video_id: lesson.video_id,
      p_video_path:
        lesson.video_path &&
        (await files.copy(VIDEOS_BUCKET, lesson.video_path)),
      p_sentences: sentences,
      p_due_at: dueAt,
    });
    if (error) throw error;
    return {
      id: newId,
      title: lesson.title,
      kind: "Luyện nói",
      path: `/student/speaking/${newId}`,
      email: true,
    };
  } catch (error) {
    console.error("Không chép được bài luyện nói sang lớp khác:", error);
    await files.undo();
    return { error: "Không giao được bài sang lớp đó, vui lòng thử lại." };
  }
}

// Giao lại một bài đã có cho lớp khác, chỉ cần chọn lớp và hạn mới
export async function shareWork(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const classId = String(formData.get("classId") ?? "");
  const id = String(formData.get("workId") ?? "");
  const due = fromInputTime(String(formData.get("dueAt") ?? ""));
  if (Number.isNaN(due.getTime()) || due.getTime() < Date.now()) {
    return { error: "Hạn nộp phải sau thời điểm hiện tại." };
  }
  const { data: classRow } = await supabase
    .from("classes")
    .select("name, grade")
    .eq("id", classId)
    .maybeSingle();
  if (!classRow || classRow.grade) return { error: "Bạn chưa chọn lớp." };

  const target = { supabase, classId, dueAt: due.toISOString() };
  const result =
    formData.get("kind") === "lesson"
      ? await copyLesson(target, id)
      : await copyHomework(target, id);
  if ("error" in result) return result;

  revalidatePath("/teacher", "layout");
  const success = `Đã giao cho "${classRow.name}".${result.note ?? ""}`;
  if (!result.email) return { success };
  const email = await notifyStudents(supabase, classId, {
    kind: result.kind,
    title: result.title,
    dueAt: target.dueAt,
    path: result.path,
  });
  return { success: `${success} ${emailNotes[email]}` };
}
