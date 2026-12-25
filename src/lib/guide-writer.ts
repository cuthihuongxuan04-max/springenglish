import type { SupabaseClient } from "@supabase/supabase-js";
import type { Question } from "@/lib/answer-key";
import {
  emptyItem,
  gapRange,
  gapsOf,
  joinScripts,
  pickGaps,
  placeGaps,
  splitScripts,
  type GuideItem,
} from "@/lib/guide";
import { chooseGaps, explainAnswers, type GuideSource } from "@/lib/guide-ai";
import { isAudio, linkFiles, type StoredFile } from "@/lib/homework";
import { readMaterials } from "@/lib/homework-materials";
import { exercisesOf, type Sheet } from "@/lib/worksheet";

// Nhiều hơn mức này thì tốn tiền AI và chờ lâu
const MAX_QUESTIONS = 100;
export class GuideTooLong extends Error {}

type Row = {
  instructions: string;
  skill: string;
  files: StoredFile[];
  questions: Question[];
  sheet: Sheet | null;
};

// AI soạn lời giải và chọn chỗ đục lỗ trong script, lưu thành bản nháp chờ giáo viên duyệt.
// Quyền xem đáp án và quyền lưu do database kiểm tra theo người đang đăng nhập.
export async function writeGuide(
  supabase: SupabaseClient,
  assignmentId: string,
  newScript?: string,
) {
  const [
    { data: assignment },
    { data: key },
    { data: notes },
    { data: saved },
  ] = await Promise.all([
    supabase
      .from("assignments")
      .select("instructions, skill, files, questions, sheet")
      .eq("id", assignmentId)
      .maybeSingle()
      .overrideTypes<Row, { merge: false }>(),
    supabase
      .from("assignment_keys")
      .select("answers")
      .eq("assignment_id", assignmentId)
      .maybeSingle()
      .overrideTypes<{ answers: string[][] }, { merge: false }>(),
    supabase
      .from("assignment_ai_keys")
      .select("content")
      .eq("assignment_id", assignmentId)
      .maybeSingle()
      .overrideTypes<{ content: string }, { merge: false }>(),
    supabase
      .from("assignment_guides")
      .select("script")
      .eq("assignment_id", assignmentId)
      .maybeSingle()
      .overrideTypes<{ script: string }, { merge: false }>(),
  ]);
  if (!assignment || !key) throw new Error("Không đọc được bài.");
  const { sheet, questions } = assignment;
  if (questions.length > MAX_QUESTIONS) {
    throw new GuideTooLong(
      `AI soạn được bài có tối đa ${MAX_QUESTIONS} câu. Bài này có ${questions.length} câu.`,
    );
  }

  const exercises = exercisesOf(assignment);
  const listening = exercises.filter(({ kind }) => kind === "listening");
  const scripts = splitScripts(newScript ?? saved?.script ?? "");
  const files = assignment.files.filter((file) => !isAudio(file));
  const materials = sheet
    ? []
    : await readMaterials(files, await linkFiles(supabase, files));
  if (assignment.instructions && !sheet) {
    materials.unshift({ text: assignment.instructions });
  }
  // Mỗi bài nghe, bài đọc được giải riêng để AI chỉ lấy dẫn chứng trong đúng bài đó
  const written = await Promise.all(
    exercises.map((exercise) => {
      const { first, count } = exercise;
      return writeExercise({
        sheet: exercise.sheet,
        materials,
        questions: questions.slice(first, first + count),
        answers: key.answers.slice(first, first + count),
        script: scripts[listening.indexOf(exercise)] ?? "",
        notes: notes?.content ?? "",
      });
    }),
  );
  const items = written.flatMap((part) => part.items);

  const { error } = await supabase.rpc("save_guide", {
    p_assignment_id: assignmentId,
    p_script: joinScripts(
      written
        .filter((_, index) => exercises[index].kind === "listening")
        .map((part) => part.script),
    ),
    p_items: items,
    p_ready: false,
  });
  if (error) throw error;
}

async function writeExercise(source: GuideSource) {
  const { sheet, questions, answers, script } = source;
  if (questions.length === 0) return { items: [], script };
  const [explained, phrases] = await Promise.all([
    explainAnswers(source),
    // Không chọn được chỗ trống thì web tự chọn, không bỏ cả lời giải
    script
      ? chooseGaps(source).catch((error) => {
          console.error("AI chưa chọn được chỗ trống:", error);
          return [];
        })
      : [],
  ]);

  const items = questions.map((_, index): GuideItem => {
    const empty = emptyItem(sheet?.inputs[index]);
    const item = explained.get(index + 1);
    if (!item) return empty;
    const { quote, quoteVi, questionVi, why, options } = item;
    return {
      quote,
      quoteVi,
      questionVi,
      why,
      options:
        empty.options.length > 0
          ? empty.options.map(
              (option) =>
                options.find(({ value }) => value === option.value) ?? option,
            )
          : options,
    };
  });
  if (!script) return { items, script };
  const withGaps = placeGaps(script, phrases);
  return {
    items,
    script:
      gapsOf(withGaps).length < gapRange(script).min
        ? pickGaps(
            withGaps,
            answers.flat(),
            items.map((item) => item.quote),
          )
        : withGaps,
  };
}
