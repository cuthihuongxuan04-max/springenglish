"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  startUnitExercise,
  submitUnitExercise,
} from "@/app/student/units/actions";
import {
  emptyAnswer,
  isBlank,
  QuestionInput,
  Verdict,
} from "@/components/unit-question";
import { clearDraft, readDraft, saveDraft } from "@/lib/draft";
import {
  formatDuration,
  formatUnitScore,
  fullAnswer,
  kinds,
  type Kind,
  type UnitAnswer,
  type UnitMarks,
  type UnitQuestion,
} from "@/lib/units";

// Bài đang làm dở. Giáo viên đã sửa đề thì bản dở không còn khớp, phải bỏ.
type Draft = { questions: string; answers: UnitAnswer[]; sounds: string[][] };

function findDraft(key: string, questions: UnitQuestion[]): Draft | null {
  const draft = readDraft(key) as Draft | null;
  return draft?.questions === JSON.stringify(questions) ? draft : null;
}

export default function UnitPractice({
  exercise,
  draftKey,
}: {
  draftKey: string;
  exercise: {
    id: string;
    kind: Kind;
    intro: string;
    questions: UnitQuestion[];
    choices: string[];
  };
}) {
  const { questions, choices, kind } = exercise;
  const { format } = kinds[kind];
  const empty = (): UnitAnswer[] => questions.map(() => emptyAnswer(kind));

  const top = useRef<HTMLDivElement>(null);
  const [answers, setAnswers] = useState(empty);
  // Âm IPA em đã chọn ở bài phát âm
  const [sounds, setSounds] = useState<string[][]>([]);
  const [hasDraft, setHasDraft] = useState(false);
  // Mỗi lượt làm lại thì các câu được vẽ mới, xóa hết những gì em đã chọn
  const [attempt, setAttempt] = useState(0);
  const [marks, setMarks] = useState<UnitMarks>();
  // Lúc bắt đầu theo đồng hồ của máy này, chỉ để hiện giờ; giờ chính thức do máy chủ tính
  const [startedAt, setStartedAt] = useState<number>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    // Máy chủ không đọc được bài dở nên phải xem sau khi trang đã mở
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHasDraft(findDraft(draftKey, questions) !== null);
  }, [draftKey, questions]);

  function change(nextAnswers: UnitAnswer[], nextSounds = sounds) {
    setAnswers(nextAnswers);
    setSounds(nextSounds);
    saveDraft(draftKey, {
      questions: JSON.stringify(questions),
      answers: nextAnswers,
      sounds: nextSounds,
    } satisfies Draft);
  }

  function answer(index: number, value: UnitAnswer) {
    change(answers.map((item, i) => (i === index ? value : item)));
  }

  function submit() {
    const blank = answers.filter(isBlank).length;
    if (
      blank > 0 &&
      !window.confirm(`Em còn ${blank} câu chưa làm xong. Vẫn nộp bài?`)
    ) {
      return;
    }
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await submitUnitExercise(exercise.id, answers);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        clearDraft(draftKey);
        setMarks(result.marks);
        top.current?.scrollIntoView({ block: "center" });
      } catch {
        setError("Chưa nộp được bài, em thử lại nhé.");
      }
    });
  }

  function start() {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await startUnitExercise(exercise.id);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        const draft = findDraft(draftKey, questions);
        setAnswers(draft?.answers ?? empty());
        setSounds(draft?.sounds ?? []);
        setAttempt((old) => old + 1);
        setMarks(undefined);
        setStartedAt(Date.now() - result.seconds * 1000);
        top.current?.scrollIntoView({ block: "center" });
      } catch {
        setError("Chưa bắt đầu được, em thử lại nhé.");
      }
    });
  }

  const problem = error && (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  );

  if (startedAt === undefined) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-background px-4 py-8 text-center">
        <p className="text-lg font-medium">{questions.length} câu</p>
        <p className="text-sm text-foreground/70">
          Đồng hồ chạy từ lúc em bấm bắt đầu đến khi nộp bài. Lần làm đầu tiên
          được tính vào bảng xếp hạng.
        </p>
        {hasDraft && (
          <p className="text-sm font-medium text-accent-dark">
            Các câu em làm dở lần trước vẫn còn.
          </p>
        )}
        <button
          type="button"
          onClick={start}
          disabled={pending}
          className="rounded-full bg-accent-dark px-8 py-3 font-medium text-white disabled:opacity-60"
        >
          {pending ? "Đang mở..." : hasDraft ? "Làm tiếp" : "Bắt đầu"}
        </button>
        {problem}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {!marks && <Stopwatch startedAt={startedAt} />}
      <div ref={top} aria-live="polite">
        {marks && (
          <div className="rounded-2xl bg-background px-4 py-4 text-center">
            <p className="text-3xl font-bold text-accent-dark">
              {formatUnitScore(marks.score)}
            </p>
            <p className="text-sm">
              Đúng {marks.correct}/{questions.length} câu, làm trong{" "}
              {formatDuration(marks.seconds)}
            </p>
          </div>
        )}
      </div>
      {exercise.intro && (
        <p className="whitespace-pre-line break-words font-medium">
          {exercise.intro}
        </p>
      )}

      {kind === "sound" && !marks && (
        <p className="text-sm text-foreground/70">
          Bấm IPA để chọn âm của phần gạch chân. Chọn đủ các từ rồi mới chọn đáp
          án.
        </p>
      )}

      {format === "match" ? (
        <MatchWords
          questions={questions}
          choices={choices}
          answers={answers as string[]}
          marks={marks}
          onAnswer={(next) => change(next)}
          hint="Bấm một từ, rồi bấm nghĩa của từ đó."
        />
      ) : format === "collocation" ? (
        <Collocations
          questions={questions}
          choices={choices}
          answers={answers as string[]}
          marks={marks}
          onAnswer={(next) => change(next)}
        />
      ) : (
        <ol className="flex flex-col gap-3">
          {questions.map((question, index) => (
            <li
              key={index}
              className="rounded-2xl border border-accent-dark/20 px-4 py-3"
            >
              <QuestionInput
                key={attempt}
                kind={kind}
                question={question}
                value={answers[index]}
                correct={marks?.key[index]}
                onChange={(value) => answer(index, value)}
                savedSounds={sounds[index]}
                onSounds={(next) =>
                  change(
                    answers,
                    questions.map((_, i) =>
                      i === index ? next : (sounds[i] ?? []),
                    ),
                  )
                }
              />
              {marks && (
                <Verdict
                  right={marks.marks[index]}
                  answer={fullAnswer(kind, question, marks.key[index])}
                  explain={marks.key[index].explain}
                />
              )}
            </li>
          ))}
        </ol>
      )}

      {problem}
      <button
        type="button"
        onClick={marks ? start : submit}
        disabled={pending}
        className="rounded-full bg-accent-dark px-6 py-3 font-medium text-white disabled:opacity-60 sm:self-start"
      >
        {pending ? "Đang xử lý..." : marks ? "Làm lại" : "Nộp bài"}
      </button>
    </div>
  );
}

function Stopwatch({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p
      role="timer"
      aria-label="Thời gian làm bài"
      className="sticky top-3 z-10 self-end rounded-full bg-accent-dark px-4 py-2 font-bold tabular-nums text-white shadow"
    >
      {formatDuration(Math.max(0, Math.floor((now - startedAt) / 1000)))}
    </p>
  );
}

// Bước 1 nối động từ với danh từ, đủ các cụm rồi mới hiện bước 2 nối với nghĩa
function Collocations({
  questions,
  choices,
  answers,
  marks,
  onAnswer,
}: {
  questions: UnitQuestion[];
  choices: string[];
  answers: string[];
  marks?: UnitMarks;
  onAnswer: (answers: string[]) => void;
}) {
  const half = questions.length / 2;
  const verbs = questions.slice(0, half);
  const nouns = answers.slice(0, half);
  const meanings = answers.slice(half);

  if (marks) {
    return (
      <ol className="flex flex-col gap-2">
        {verbs.map((verb, index) => (
          <li
            key={index}
            className="flex flex-col gap-1 break-words rounded-2xl border border-accent-dark/20 px-4 py-3 text-sm"
          >
            <p className="text-base">
              <span lang="en" className="font-bold">
                {verb.label}. {verb.text} {marks.key[index].accepted[0]}
              </span>
              : {marks.key[index + half].accepted[0]}
            </p>
            <Chosen
              label="Nối động từ với danh từ"
              right={marks.marks[index]}
              answer={nouns[index] && `${verb.text} ${nouns[index]}`}
            />
            <Chosen
              label="Nối với nghĩa"
              right={marks.marks[index + half]}
              answer={meanings[index]}
            />
            {marks.key[index].explain && (
              <p className="whitespace-pre-line">{marks.key[index].explain}</p>
            )}
          </li>
        ))}
      </ol>
    );
  }

  return (
    <>
      <h3 className="font-bold">Bước 1. Nối động từ với danh từ</h3>
      <MatchWords
        questions={verbs}
        choices={choices.slice(0, half)}
        answers={nouns}
        onAnswer={(next) => onAnswer([...next, ...meanings])}
        hint="Bấm một động từ, rồi bấm danh từ đi với nó."
      />
      <h3 className="mt-2 font-bold">Bước 2. Nối cụm từ với nghĩa</h3>
      {nouns.every(Boolean) ? (
        <MatchWords
          questions={verbs.map((verb, index) => ({
            ...verb,
            text: `${verb.text} ${nouns[index]}`,
          }))}
          choices={choices.slice(half)}
          answers={meanings}
          onAnswer={(next) => onAnswer([...nouns, ...next])}
          hint="Bấm một cụm từ, rồi bấm nghĩa của cụm từ đó."
        />
      ) : (
        <p className="text-sm text-foreground/70">
          Nối xong bước 1 thì bước 2 hiện ra.
        </p>
      )}
    </>
  );
}

function Chosen({
  label,
  right,
  answer,
}: {
  label: string;
  right: boolean;
  answer: string;
}) {
  return (
    <p className={right ? "text-accent-dark" : "text-red-600"}>
      {label}: {right ? "✓ Đúng" : `✗ Sai, em chọn: ${answer || "(bỏ trống)"}`}
    </p>
  );
}

function MatchWords({
  questions,
  choices,
  answers,
  marks,
  onAnswer,
  hint,
}: {
  questions: UnitQuestion[];
  choices: string[];
  answers: string[];
  marks?: UnitMarks;
  onAnswer: (answers: string[]) => void;
  hint: string;
}) {
  const [active, setActive] = useState(0);
  // Hai từ cùng nghĩa thì một nghĩa được nối với nhiều từ
  const oneToOne = choices.length >= questions.length;

  function pick(choice: string) {
    const next = answers.map((item, index) =>
      index === active ? choice : oneToOne && item === choice ? "" : item,
    );
    onAnswer(next);
    const waiting = questions
      .map((_, step) => (active + 1 + step) % questions.length)
      .find((index) => !next[index]);
    if (waiting !== undefined) setActive(waiting);
  }

  if (marks) {
    return (
      <ol className="flex flex-col gap-2">
        {questions.map((question, index) => (
          <li
            key={index}
            className="break-words rounded-2xl border border-accent-dark/20 px-4 py-3"
          >
            <span lang="en" className="font-bold">
              {question.label}. {question.text}
            </span>
            : {answers[index] || "(bỏ trống)"}
            <Verdict
              right={marks.marks[index]}
              answer={fullAnswer("match", question, marks.key[index])}
              explain={marks.key[index].explain}
            />
          </li>
        ))}
      </ol>
    );
  }

  return (
    <>
      <p className="text-sm text-foreground/70">{hint}</p>
      <div className="grid grid-cols-2 gap-3">
        <ul aria-label="Cột trái" className="flex min-w-0 flex-col gap-2">
          {questions.map((question, index) => (
            <li key={index}>
              <button
                type="button"
                lang="en"
                aria-pressed={index === active}
                onClick={() => setActive(index)}
                className={`w-full break-words rounded-xl border px-3 py-2 text-left ${
                  index === active
                    ? "border-accent-dark bg-accent-dark text-white"
                    : answers[index]
                      ? "border-accent-dark/40 bg-accent/30"
                      : "border-accent-dark/20"
                }`}
              >
                <span className="font-bold">{question.label}.</span>{" "}
                {question.text}
              </button>
            </li>
          ))}
        </ul>
        <ul aria-label="Cột phải" className="flex min-w-0 flex-col gap-2">
          {choices.map((choice) => {
            const usedBy = questions
              .filter((_, index) => answers[index] === choice)
              .map((question) => question.label);
            return (
              <li key={choice}>
                <button
                  type="button"
                  onClick={() => pick(choice)}
                  className={`w-full break-words rounded-xl border px-3 py-2 text-left hover:bg-accent/40 ${
                    usedBy.length > 0
                      ? "border-accent-dark/40 bg-accent/30"
                      : "border-accent-dark/20"
                  }`}
                >
                  {usedBy.length > 0 && (
                    <span className="mr-2 inline-block rounded-full bg-accent-dark px-2 text-sm font-bold text-white">
                      {usedBy.join(", ")}
                    </span>
                  )}
                  {choice}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
