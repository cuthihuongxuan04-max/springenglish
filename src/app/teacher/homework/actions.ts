"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { FormState } from "@/components/single-field-form";
import {
  formatAnswerKey,
  parseAnswerKey,
  type Question,
} from "@/lib/answer-key";
import { requireArea } from "@/lib/auth";
import { fromInputTime } from "@/lib/dates";
import {
  buildAiGrade,
  HOMEWORK_BUCKET,
  isAudio,
  linkFiles,
  parseFiles,
  skillLabels,
  stageLabels,
  type StoredFile,
} from "@/lib/homework";
import { aiGradingEnabled, gradeHomework } from "@/lib/homework-ai";
import { readMaterials, UnreadableFile } from "@/lib/homework-materials";
import { GuideTooLong, writeGuide } from "@/lib/guide-writer";
import {
  cleanScript,
  gapsOf,
  joinScripts,
  parseGuideItems,
  pickGaps,
} from "@/lib/guide";
import type { EssayMark } from "@/lib/essay";
import { emailNotes, notifyStudents } from "@/lib/notify";
import { isVideoSheet } from "@/lib/video-gaps";
import { sheetExercises, type Sheet, type Worksheet } from "@/lib/worksheet";

// Bài dài hơn mức này thì tốn tiền AI và thường là nộp nhầm file
const MAX_AI_TEXT = 60_000;
// Chừa chỗ cho dấu ngoặc của các từ bị đục
const MAX_SCRIPTS = 55_000;

// Bài làm trên web do trình duyệt của giáo viên đổi từ file Word. Database kiểm tra lại
// quyền và số câu.
function readWorksheet(formData: FormData): SheetAndKey | null {
  try {
    const data = JSON.parse(String(formData.get("worksheet") ?? ""));
    return data?.sheet &&
      Array.isArray(data.key) &&
      data.key.length > 0 &&
      (!data.sheet.video || isVideoSheet(data.sheet))
      ? { sheet: data.sheet, key: data.key }
      : null;
  } catch {
    return null;
  }
}

type SheetAndKey = Pick<Worksheet, "sheet" | "key">;

// Audio của từng bài nghe là file thứ mấy trong các file vừa tải lên, -1 là chưa có
function readAudioFiles(formData: FormData): number[] {
  try {
    const data = JSON.parse(String(formData.get("audioFiles") ?? ""));
    return Array.isArray(data) ? data.map(Number) : [];
  } catch {
    return [];
  }
}

function uploadedFiles(formData: FormData): StoredFile[] {
  const files = parseFiles(formData.get("files"));
  return Array.isArray(files)
    ? files.filter((file) => typeof file?.path === "string")
    : [];
}

const listeningOf = (skill: string, { sheet }: SheetAndKey) =>
  sheetExercises(sheet, skill).filter(({ kind }) => kind === "listening");
const readScripts = (formData: FormData) =>
  formData.getAll("script").map((text) => cleanScript(String(text)));

// Đề có nhiều bài nghe thì audio gắn vào đúng bài
function attachAudio(worksheet: SheetAndKey, formData: FormData): SheetAndKey {
  if (!worksheet.sheet.exercises) return worksheet;
  const files = uploadedFiles(formData);
  const audio = readAudioFiles(formData);
  let at = 0;
  const exercises = worksheet.sheet.exercises.map((exercise) => {
    if (exercise.kind !== "listening") return exercise;
    const path = files[audio[at++]]?.path;
    return path ? { ...exercise, audio: path } : exercise;
  });
  return { ...worksheet, sheet: { ...worksheet.sheet, exercises } };
}

// Bài nghe thiếu script hoặc audio vẫn giao được, chỉ nhắc để giáo viên biết
function listeningGaps(
  skill: string,
  worksheet: SheetAndKey,
  formData: FormData,
) {
  const audio = readAudioFiles(formData);
  const scripts = readScripts(formData);
  const files = uploadedFiles(formData);
  const parts = listeningOf(skill, worksheet);
  const namesOf = (isMissing: (index: number) => boolean) =>
    parts
      .filter((_, index) => isMissing(index))
      .map(({ title }) => title || "Bài này")
      .join(", ");
  const noAudio = namesOf(
    (index) =>
      !(audio[index] >= 0) && !(parts.length === 1 && files.some(isAudio)),
  );
  const noScript = namesOf((index) => !scripts[index]);
  return [
    noAudio && ` ${noAudio} chưa có audio.`,
    noScript &&
      ` ${noScript} chưa có transcript nên em dưới 70% chưa phải điền lại. Bạn thêm ở mục Lời giải chi tiết nhé.`,
  ]
    .filter(Boolean)
    .join("");
}

// Lưu script bài nghe và file đáp án (chỉ giáo viên xem được), rồi để AI soạn lời giải
// trong lúc giáo viên làm việc khác. Lỗi ở đây không làm hỏng việc giao bài.
async function prepareGuide(
  supabase: Awaited<ReturnType<typeof requireArea>>["supabase"],
  assignmentId: string,
  skill: string,
  worksheet: SheetAndKey,
  formData: FormData,
) {
  if (!["reading", "listening", "mixed"].includes(skill)) return "";
  const notes = String(formData.get("keyNotes") ?? "")
    .trim()
    .slice(0, MAX_AI_TEXT);
  const scripts = readScripts(formData);
  if (notes) {
    await supabase.rpc("save_ai_key", {
      p_assignment_id: assignmentId,
      p_content: notes,
    });
  }
  if (scripts.some(Boolean)) {
    await supabase.rpc("save_guide", {
      p_assignment_id: assignmentId,
      p_script: joinScripts(
        listeningOf(skill, worksheet).map(({ first, count }, index) =>
          pickGaps(
            scripts[index] ?? "",
            worksheet.key
              .slice(first, first + count)
              .flatMap((item) => item.accepted),
          ),
        ),
      ),
      p_items: [],
      p_ready: false,
    });
  }
  if (!aiGradingEnabled()) return "";
  after(async () => {
    try {
      await writeGuide(supabase, assignmentId);
    } catch (error) {
      console.error("AI chưa soạn được lời giải:", error);
    }
  });
  return " AI đang soạn lời giải, khoảng 1 phút nữa bạn mở bài ra duyệt nhé.";
}

export async function createAssignment(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const title = String(formData.get("title") ?? "").trim();
  const skill = String(formData.get("skill") ?? "");
  const stage = String(formData.get("stage") ?? "");
  const classId = String(formData.get("classId") ?? "");
  const dueAt = fromInputTime(String(formData.get("dueAt") ?? ""));

  if (!title || title.length > 200) {
    return { error: "Tên bài cần có từ 1 đến 200 ký tự." };
  }
  if (!Object.hasOwn(stageLabels, stage)) {
    return { error: "Vui lòng chọn Pre-class, In-class hoặc Post-class." };
  }
  if (!Object.hasOwn(skillLabels, skill)) {
    return { error: "Vui lòng chọn kỹ năng." };
  }
  if (Number.isNaN(dueAt.getTime()) || dueAt.getTime() < Date.now()) {
    return { error: "Hạn nộp phải sau thời điểm hiện tại." };
  }
  const onWeb = formData.get("mode") === "web";
  const chosen = onWeb ? readWorksheet(formData) : null;
  if (onWeb && !chosen) {
    return {
      error:
        "Bài chưa có câu nào. Bạn xem lại file đề, hoặc link YouTube và các từ đã đục.",
    };
  }
  if (readScripts(formData).join("").length > MAX_SCRIPTS) {
    return { error: "Transcript dài quá, vui lòng bỏ bớt phần không cần." };
  }
  const worksheet = chosen && attachAudio(chosen, formData);
  const key = parseAnswerKey(String(formData.get("key") ?? ""));
  if (key.error) {
    return { error: key.error };
  }

  const { data: id, error } = await supabase.rpc("create_assignment", {
    p_class_id: classId,
    p_title: title,
    p_instructions: String(formData.get("instructions") ?? ""),
    p_skill: skill,
    p_due_at: dueAt.toISOString(),
    p_files: parseFiles(formData.get("files")) ?? [],
    p_key: worksheet?.key ?? key.items,
    p_stage: stage,
    p_sheet: worksheet?.sheet ?? null,
  });
  if (error) {
    return { error: "Không giao được bài, vui lòng thử lại." };
  }
  // Bài xem video điền từ không có audio, lời giải
  const fromFile = worksheet && !worksheet.sheet.video ? worksheet : null;
  const guideNote = fromFile
    ? await prepareGuide(supabase, String(id), skill, fromFile, formData)
    : "";

  revalidatePath("/teacher/homework");
  const success = `Đã giao bài "${title}".${fromFile ? listeningGaps(skill, fromFile, formData) : ""}${guideNote}`;
  // Bài In-class làm ngay trên lớp nên không cần gửi email
  if (stage === "in") return { success };
  const email = await notifyStudents(supabase, classId, {
    kind: stageLabels[stage],
    title,
    dueAt: dueAt.toISOString(),
    path: `/student/homework/${id}`,
  });
  return { success: `${success} ${emailNotes[email]}` };
}

export async function gradeSubmission(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const rawScore = String(formData.get("score") ?? "").trim();
  const score = Number(rawScore);

  if (!rawScore || !(score >= 0 && score <= 10)) {
    return { error: "Điểm phải từ 0 đến 10." };
  }

  const { error } = await supabase.rpc("grade_submission", {
    p_submission_id: String(formData.get("submissionId") ?? ""),
    p_score: score,
    p_feedback: String(formData.get("feedback") ?? ""),
  });
  if (error) {
    return { error: "Không lưu được điểm, vui lòng thử lại." };
  }

  revalidatePath("/teacher/homework", "layout");
  return { success: "Đã lưu điểm." };
}

// Trả bài viết đã chữa để em sửa và nộp bản mới
export async function returnEssay(
  submissionId: string,
  content: string,
  marks: EssayMark[],
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("mark_essay", {
    p_submission_id: submissionId,
    p_content: content,
    p_marks: marks,
    p_note: null,
    p_return: true,
  });
  if (error) {
    return {
      error: error.message.includes("CONTENT_CHANGED")
        ? "Em vừa nộp bản mới, bạn tải lại trang nhé."
        : "Chưa trả được bài, vui lòng thử lại.",
    };
  }
  revalidatePath("/teacher/homework", "layout");
  return {};
}

export async function saveAnswerKey(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const key = parseAnswerKey(String(formData.get("key") ?? ""));
  if (key.error) {
    return { error: key.error };
  }

  const { error } = await supabase.rpc("save_answer_key", {
    p_assignment_id: String(formData.get("assignmentId") ?? ""),
    p_key: key.items,
  });
  if (error) {
    return {
      error: error.message.includes("QUESTIONS_CHANGED")
        ? "Đã có học sinh điền phiếu nên chỉ sửa được đáp án, không thêm bớt hay đổi số câu."
        : "Không lưu được đáp án, vui lòng thử lại.",
    };
  }

  revalidatePath("/teacher/homework", "layout");
  return { success: "Đã lưu đáp án." };
}

export async function saveWorksheet(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const worksheet = readWorksheet(formData);
  if (!worksheet) {
    return { error: "Bài chưa có câu nào, bạn xem lại đề nhé." };
  }

  const { error } = await supabase.rpc("save_worksheet", {
    p_assignment_id: String(formData.get("assignmentId") ?? ""),
    p_sheet: worksheet.sheet,
    p_key: worksheet.key,
  });
  if (error) {
    return {
      error: error.message.includes("QUESTIONS_CHANGED")
        ? "Đã có học sinh nộp bài nên chỉ sửa được đáp án, không đổi được đề."
        : "Không lưu được, vui lòng thử lại.",
    };
  }

  revalidatePath("/teacher/homework", "layout");
  return { success: "Đã lưu." };
}

export async function saveAiKey(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const content = String(formData.get("content") ?? "").trim();
  if (content.length > MAX_AI_TEXT) {
    return { error: "Đáp án dài quá, vui lòng bỏ bớt phần không cần." };
  }
  const { error } = await supabase.rpc("save_ai_key", {
    p_assignment_id: String(formData.get("assignmentId") ?? ""),
    p_content: content,
  });
  if (error) return { error: "Không lưu được đáp án, vui lòng thử lại." };

  revalidatePath("/teacher/homework", "layout");
  return { success: content ? "Đã lưu đáp án." : "Đã xóa đáp án." };
}

type GradingRow = {
  content: string;
  files: StoredFile[];
  assignments: {
    instructions: string;
    files: StoredFile[];
    questions: Question[];
    due_at: string;
    assignment_keys: { answers: string[][] } | null;
    assignment_ai_keys: { content: string } | null;
  };
};

// AI chấm thử một bài. Điểm chưa tới học sinh cho đến khi giáo viên bấm lưu.
export async function gradeWithAi(submissionId: string): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  if (!aiGradingEnabled()) return { error: "Web chưa cài AI." };

  // Trợ giảng và giáo viên của lớp mới đọc được dòng này
  const { data: submission } = await supabase
    .from("submissions")
    .select(
      "content, files, assignments(instructions, files, questions, due_at, assignment_keys(answers), assignment_ai_keys(content))",
    )
    .eq("id", submissionId)
    .maybeSingle()
    .overrideTypes<GradingRow, { merge: false }>();
  if (!submission) return { error: "Không tìm thấy bài nộp." };
  const { assignments: assignment } = submission;

  try {
    const links = await linkFiles(supabase, [
      ...assignment.files,
      ...submission.files,
    ]);
    const [sheet, work] = await Promise.all([
      readMaterials(
        assignment.files.filter((file) => !isAudio(file)),
        links,
      ),
      readMaterials(submission.files, links),
    ]);
    if (assignment.instructions)
      sheet.unshift({ text: assignment.instructions });
    if (submission.content) work.unshift({ text: submission.content });
    if (work.length === 0) return { error: "Bài này không có gì để chấm." };
    const length = [...sheet, ...work].reduce(
      (total, item) => total + ("text" in item ? item.text.length : 0),
      0,
    );
    if (length > MAX_AI_TEXT * 2)
      return { error: "Bài dài quá, AI không chấm được." };

    const reply = await gradeHomework({
      sheet,
      work,
      key:
        assignment.assignment_ai_keys?.content ??
        formatAnswerKey(
          assignment.questions,
          assignment.assignment_keys?.answers ?? [],
        ),
    });
    const { error } = await supabase.rpc("save_ai_grade", {
      p_submission_id: submissionId,
      p_result: buildAiGrade(
        reply,
        new Date(assignment.due_at).getTime() < Date.now(),
      ),
    });
    if (error) throw error;
  } catch (error) {
    if (error instanceof UnreadableFile) return { error: error.message };
    console.error("AI chấm bài lỗi:", error);
    return { error: "AI chưa chấm được, vui lòng thử lại." };
  }

  revalidatePath("/teacher/homework", "layout");
  return {};
}

// Giáo viên bấm "AI soạn lời giải". Bản nháp được lưu luôn, học sinh chưa xem được.
export async function writeGuideWithAi(
  assignmentId: string,
  script: string,
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  if (!aiGradingEnabled()) return { error: "Web chưa cài AI." };
  try {
    await writeGuide(supabase, assignmentId, script);
  } catch (error) {
    if (error instanceof UnreadableFile || error instanceof GuideTooLong) {
      return { error: error.message };
    }
    console.error("AI soạn lời giải lỗi:", error);
    return { error: "AI chưa soạn được, vui lòng thử lại." };
  }
  revalidatePath("/teacher/homework", "layout");
  return {};
}

export async function saveGuide(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  let items: ReturnType<typeof parseGuideItems>;
  try {
    items = parseGuideItems(JSON.parse(String(formData.get("items") ?? "")));
  } catch {
    return { error: "Không lưu được, vui lòng tải lại trang." };
  }
  const script = String(formData.get("script") ?? "");
  const { error } = await supabase.rpc("save_guide", {
    p_assignment_id: String(formData.get("assignmentId") ?? ""),
    p_script: script,
    p_items: items,
    p_ready: true,
  });
  if (error) return { error: "Không lưu được, vui lòng thử lại." };

  revalidatePath("/teacher/homework", "layout");
  const gaps = gapsOf(script).length;
  return {
    success: `Đã lưu, học sinh nộp bài xong sẽ xem được.${
      gaps > 0 ? ` Script có ${gaps} chỗ trống.` : ""
    }`,
  };
}

// Audio gắn với từng bài nghe trong đề thì phải giữ, bỏ đi là bài nghe mất tiếng
const audioInSheet = (sheet: Sheet | null) =>
  new Set(sheet?.exercises?.flatMap(({ audio }) => audio ?? []));

export async function updateAssignment(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const id = String(formData.get("assignmentId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const dueAt = fromInputTime(String(formData.get("dueAt") ?? ""));
  if (!title || title.length > 200) {
    return { error: "Tên bài cần có từ 1 đến 200 ký tự." };
  }
  if (Number.isNaN(dueAt.getTime())) {
    return { error: "Vui lòng chọn hạn nộp." };
  }

  const { data: assignment } = await supabase
    .from("assignments")
    .select("files, sheet")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      { files: StoredFile[]; sheet: Sheet | null },
      { merge: false }
    >();
  if (!assignment) return { error: "Không tìm thấy bài này." };
  const locked = audioInSheet(assignment.sheet);
  const unwanted = new Set(formData.getAll("removeFile").map(String));
  const removed = assignment.files.filter(
    ({ path }) => unwanted.has(path) && !locked.has(path),
  );
  const files = [
    ...assignment.files.filter((file) => !removed.includes(file)),
    ...uploadedFiles(formData),
  ];

  const { error } = await supabase.rpc("update_assignment", {
    p_assignment_id: id,
    p_title: title,
    p_instructions: String(formData.get("instructions") ?? ""),
    p_skill: String(formData.get("skill") ?? ""),
    p_stage: String(formData.get("stage") ?? ""),
    p_due_at: dueAt.toISOString(),
    p_files: files,
  });
  if (error) {
    if (error.message.includes("DUE_PAST")) {
      return { error: "Hạn nộp mới phải sau thời điểm hiện tại." };
    }
    if (error.message.includes("INVALID_FILES")) {
      return { error: "Mỗi bài gửi kèm tối đa 10 file." };
    }
    return { error: "Không lưu được, vui lòng thử lại." };
  }
  if (removed.length > 0) {
    await supabase.storage
      .from(HOMEWORK_BUCKET)
      .remove(removed.map(({ path }) => path));
  }

  revalidatePath("/teacher/homework", "layout");
  return { success: "Đã lưu thay đổi." };
}

// withWork: giáo viên đã đồng ý xóa luôn bài làm của học sinh
export async function deleteAssignment(
  assignmentId: string,
  withWork: boolean,
): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { data: assignment } = await supabase
    .from("assignments")
    .select("files, submissions(files)")
    .eq("id", assignmentId)
    .maybeSingle()
    .overrideTypes<
      { files: StoredFile[]; submissions: { files: StoredFile[] }[] },
      { merge: false }
    >();
  const { error } = await supabase.rpc("delete_assignment", {
    p_assignment_id: assignmentId,
    p_with_submissions: withWork,
  });
  if (error) {
    return {
      error: error.message.includes("HAS_SUBMISSIONS")
        ? "Vừa có học sinh nộp bài. Bạn tải lại trang rồi bấm xóa lại nhé."
        : "Không xóa được bài, vui lòng thử lại.",
    };
  }

  const paths = [
    ...(assignment?.files ?? []),
    ...(assignment?.submissions ?? []).flatMap(({ files }) => files),
  ].map(({ path }) => path);
  if (paths.length > 0) {
    await supabase.storage.from(HOMEWORK_BUCKET).remove(paths);
  }
  revalidatePath("/teacher/homework");
  return {};
}
