"use client";

import { Fragment, useState, useTransition } from "react";
import { saveGuide, writeGuideWithAi } from "@/app/teacher/homework/actions";
import ActionForm from "@/components/action-form";
import { inputClass } from "@/components/field";
import ScriptInput from "@/components/script-input";
import WorksheetText from "@/components/worksheet-text";
import type { Question } from "@/lib/answer-key";
import {
  emptyItem,
  gapsOf,
  hasContent,
  joinScripts,
  pickGaps,
  plainScript,
  questionLabels,
  scriptWords,
  splitScripts,
  toggleGap,
  type GuideItem,
  type SavedGuide,
} from "@/lib/guide";
import {
  exercisesOf,
  markEvidence,
  markSheet,
  type Exercise,
  type Sheet,
} from "@/lib/worksheet";

const quietButton =
  "self-start rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark disabled:opacity-60";

function TextBox({
  label,
  value,
  onChange,
  lang,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  lang?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-foreground/80">
      {label}
      <textarea
        lang={lang}
        // Cao vừa đủ chữ để giáo viên đọc lướt được ngay
        rows={Math.min(6, Math.max(1, Math.ceil(value.length / 55)))}
        maxLength={5000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} field-sizing-content font-normal text-foreground`}
      />
    </label>
  );
}

// Bấm vào từ trong script để đục lỗ hoặc bỏ đục
function ScriptGaps({
  title,
  script,
  answers,
  quotes,
  onChange,
}: {
  title: string;
  script: string;
  answers: string[];
  quotes: string[];
  onChange: (script: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">
        Script{title && ` ${title.toLowerCase()}`}, {gapsOf(script).length} chỗ
        trống. Bấm vào từ để đục hoặc bỏ đục.
      </p>
      <div
        lang="en"
        className="max-h-80 overflow-y-auto rounded-2xl border border-accent-dark/20 px-4 py-3 leading-8"
      >
        {scriptWords(script).map((line, lineIndex) => (
          <p key={lineIndex} className="whitespace-pre-wrap">
            {line.map((word, wordIndex) =>
              word.isWord ? (
                <button
                  key={wordIndex}
                  type="button"
                  aria-pressed={word.isGap}
                  onClick={() =>
                    onChange(toggleGap(script, lineIndex, wordIndex))
                  }
                  className={
                    word.isGap
                      ? "rounded-md bg-accent-dark px-1.5 font-bold text-white"
                      : "rounded-md hover:bg-accent/40"
                  }
                >
                  {word.text}
                </button>
              ) : (
                <span
                  key={wordIndex}
                  className={word.isSpeaker ? "font-bold" : undefined}
                >
                  {word.text}
                </span>
              ),
            )}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() =>
            onChange(pickGaps(plainScript(script), answers, quotes))
          }
          className={quietButton}
        >
          Web chọn lại chỗ trống
        </button>
        <button
          type="button"
          onClick={() => onChange("")}
          className={quietButton}
        >
          Đổi script
        </button>
      </div>
    </div>
  );
}

// Dẫn chứng phải chép đúng trong script hoặc bài đọc thì web mới gạch chân được
function missingEvidence(
  { sheet }: Exercise,
  script: string,
  quotes: string[],
): number[] {
  const evidence = quotes.map((quote) => ({ quote, label: "" }));
  if (!script) return sheet ? markSheet(sheet, evidence).missing : [];
  const lines = plainScript(script).split("\n");
  const within = lines.map((_, index) => index);
  return markEvidence(
    lines,
    evidence.map((item) => ({ ...item, within })),
  ).missing;
}

// Giáo viên xem và sửa lời giải AI soạn, rồi cho học sinh xem
export default function GuideField({
  assignmentId,
  questions,
  answers,
  sheet,
  skill,
  canUseAi,
  initial,
}: {
  assignmentId: string;
  questions: Question[];
  answers: string[][];
  sheet: Sheet | null;
  skill: string;
  canUseAi: boolean;
  initial: SavedGuide | null;
}) {
  const [draft, setItems] = useState(initial?.items ?? []);
  const [script, setScript] = useState(initial?.script ?? "");
  // AI soạn xong, hoặc đổi đề làm mất lời giải cũ: lấy lại bản mới lưu
  const [savedAt, setSavedAt] = useState(initial?.updated_at);
  if (initial && initial.updated_at !== savedAt) {
    setSavedAt(initial.updated_at);
    setItems(initial.items);
    setScript(initial.script);
  }
  const items = questions.map((_, index) =>
    hasContent(draft[index]) ? draft[index] : emptyItem(sheet?.inputs[index]),
  );
  const [error, setError] = useState<string>();
  const [writing, startWriting] = useTransition();
  const exercises = exercisesOf({ skill, sheet, questions });
  const labels = questionLabels(questions, exercises);
  const filled = items.some(hasContent);
  const listening = exercises.filter(({ kind }) => kind === "listening");
  const scripts = listening.map(
    (_, index) => splitScripts(script)[index] ?? "",
  );
  const setPart = (part: number, text: string) =>
    setScript(joinScripts(scripts.map((old, i) => (i === part ? text : old))));
  const answersOf = ({ first, count }: Exercise) =>
    answers.slice(first, first + count).flat();
  const quotesOf = ({ first, count }: Exercise) =>
    items.slice(first, first + count).map((item) => item.quote);
  const titleAt = new Map(
    exercises.map(({ first, title }) => [first, title] as const),
  );

  const missing = new Set(
    exercises.flatMap((exercise) =>
      missingEvidence(
        exercise,
        scripts[listening.indexOf(exercise)] ?? "",
        quotesOf(exercise),
      ).map((index) => exercise.first + index),
    ),
  );

  const update = (index: number, change: Partial<GuideItem>) =>
    setItems(
      items.map((item, i) => (i === index ? { ...item, ...change } : item)),
    );

  function askAi() {
    if (
      filled &&
      !window.confirm("AI soạn lại thì lời giải đang có sẽ bị thay. Tiếp tục?")
    ) {
      return;
    }
    setError(undefined);
    startWriting(async () => {
      try {
        const result = await writeGuideWithAi(assignmentId, script);
        setError(result.error);
      } catch {
        setError("AI chưa soạn được, vui lòng thử lại.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {listening.map((exercise, part) =>
        scripts[part] ? null : (
          <ScriptInput
            key={part}
            label={`File script ${exercise.title.toLowerCase() || "bài nghe"} (.docx)`}
            value=""
            onChange={(value) =>
              setPart(part, pickGaps(value, answersOf(exercise)))
            }
          />
        ),
      )}
      {canUseAi && (
        <button
          type="button"
          onClick={askAi}
          disabled={writing}
          className={quietButton}
        >
          {writing
            ? "AI đang soạn, khoảng 1 phút..."
            : filled
              ? "AI soạn lại"
              : listening.length > 0
                ? "AI soạn lời giải và đục script"
                : "AI soạn lời giải"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <ActionForm
        action={saveGuide}
        buttonLabel={
          initial?.ready ? "Lưu thay đổi" : "Lưu và cho học sinh xem"
        }
      >
        <input type="hidden" name="assignmentId" value={assignmentId} />
        <input type="hidden" name="script" value={script} />
        <input type="hidden" name="items" value={JSON.stringify(items)} />
        {listening.map(
          (exercise, part) =>
            scripts[part] && (
              <ScriptGaps
                key={part}
                title={exercise.title}
                script={scripts[part]}
                answers={answersOf(exercise)}
                quotes={quotesOf(exercise)}
                onChange={(text) => setPart(part, text)}
              />
            ),
        )}
        <div className="flex flex-col gap-2">
          {items.map((item, index) => {
            const input = sheet?.inputs[index];
            return (
              <Fragment key={index}>
                {titleAt.get(index) && (
                  <h4 className="mt-2 font-bold text-accent-dark">
                    {titleAt.get(index)}
                  </h4>
                )}
                <details className="rounded-xl border border-accent-dark/20 px-4 py-2">
                  <summary className="cursor-pointer text-sm font-medium">
                    {labels[index]}
                    {answers[index]?.length > 0 &&
                      `: ${answers[index].join(" / ")}`}
                    {!hasContent(item) && (
                      <span className="text-foreground/60"> (chưa có)</span>
                    )}
                    {missing.has(index) && (
                      <span className="text-red-600">
                        {" "}
                        (dẫn chứng chưa khớp bài)
                      </span>
                    )}
                  </summary>
                  <div className="flex flex-col gap-3 py-3">
                    <TextBox
                      label="Nghĩa câu hỏi"
                      value={item.questionVi}
                      onChange={(questionVi) => update(index, { questionVi })}
                    />
                    <TextBox
                      label="Dẫn chứng, chép đúng câu trong bài"
                      lang="en"
                      value={item.quote}
                      onChange={(quote) => update(index, { quote })}
                    />
                    {missing.has(index) && (
                      <p className="text-sm text-red-600">
                        Web không tìm thấy câu này trong bài nên chưa gạch chân
                        được.
                      </p>
                    )}
                    <TextBox
                      label="Nghĩa dẫn chứng"
                      value={item.quoteVi}
                      onChange={(quoteVi) => update(index, { quoteVi })}
                    />
                    <TextBox
                      label="Vì sao đúng"
                      value={item.why}
                      onChange={(why) => update(index, { why })}
                    />
                    {item.options.map((option, optionIndex) => {
                      const change = (next: Partial<typeof option>) =>
                        update(index, {
                          options: item.options.map((old, i) =>
                            i === optionIndex ? { ...old, ...next } : old,
                          ),
                        });
                      const shown = input?.options?.find(
                        ({ value }) => value === option.value,
                      )?.text;
                      const right = answers[index]?.includes(option.value);
                      return (
                        <div
                          key={option.value || optionIndex}
                          className="flex flex-col gap-2 border-l-2 border-accent-dark/20 pl-3"
                        >
                          <p lang="en" className="text-sm font-medium">
                            {option.value}
                            {shown && (
                              <>
                                . <WorksheetText text={shown} />
                              </>
                            )}
                            {right && " ✓"}
                          </p>
                          {shown && (
                            <TextBox
                              label="Nghĩa"
                              value={option.vi}
                              onChange={(vi) => change({ vi })}
                            />
                          )}
                          {!right && (
                            <TextBox
                              label="Vì sao sai"
                              value={option.why}
                              onChange={(why) => change({ why })}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              </Fragment>
            );
          })}
        </div>
      </ActionForm>
    </div>
  );
}
