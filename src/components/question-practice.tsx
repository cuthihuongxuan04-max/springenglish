"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import FeedbackNote, { RedoNote } from "@/components/feedback-note";
import IdeaNotes from "@/components/idea-notes";
import QuestionCard from "@/components/question-card";
import RedoList, { useFeedback } from "@/components/redo-list";
import { CameraPreview, TakeVideo } from "@/components/take-video";
import { useLeaveWarning } from "@/lib/leave-warning";
import { openCamera, startRecording } from "@/lib/recorder";
import { recordingMessage, saveTake } from "@/lib/save-take";
import {
  formatDuration,
  questionParts,
  type Feedback,
  type Question,
} from "@/lib/speaking";
import { formatTime } from "@/lib/subtitles";
import { findTakes, forgetTake, keepTake } from "@/lib/unsaved-takes";

type Phase =
  | { name: "idle" }
  | { name: "opening" }
  | { name: "preparing" }
  | { name: "recording"; stream: MediaStream }
  | { name: "review"; take: Blob; url: string };

const primary =
  "rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60";
const secondary =
  "rounded-full border border-accent-dark/30 px-5 py-3 text-sm font-medium text-accent-dark disabled:opacity-60";

// Đếm ngược, hết giờ thì gọi onEnd
function Countdown({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    const finishAt = performance.now() + seconds * 1000;
    const timer = setInterval(() => {
      const rest = Math.ceil((finishAt - performance.now()) / 1000);
      setLeft(Math.max(rest, 0));
      if (rest <= 0) {
        clearInterval(timer);
        end.current();
      }
    }, 200);
    return () => clearInterval(timer);
  }, [seconds]);
  return <span className="tabular-nums">{formatTime(left)}</span>;
}

// Đếm giờ đã nói, không giới hạn
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const startedAt = performance.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((performance.now() - startedAt) / 1000)),
      200,
    );
    return () => clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{formatTime(seconds)}</span>;
}

function QuestionItem({
  number,
  question,
  pictureUrl,
  savedUrl,
  unsavedTake,
  feedback,
  notes,
  locked,
  onBusy,
  save,
  keep,
  forget,
}: {
  number: number;
  question: Question;
  pictureUrl?: string;
  savedUrl?: string;
  // Bản quay lần trước chưa bấm lưu, còn giữ trên máy của em
  unsavedTake?: Blob;
  feedback?: Feedback;
  // Ô nháp, hiện suốt lúc chuẩn bị và lúc quay
  notes: ReactNode;
  // Câu khác đang dùng camera
  locked: boolean;
  onBusy: (busy: boolean) => void;
  save: (take: Blob, url: string) => Promise<void>;
  keep: (take: Blob) => void;
  forget: () => void;
}) {
  const stopRecorder = useRef<() => void>(null);
  // Link nghe thử của bản chưa lưu, bỏ đi thì phải giải phóng
  const unsavedUrl = useRef<string>(null);
  // Tăng lên mỗi lần chuyển bước, để việc đang chờ của bước cũ tự bỏ qua
  const step = useRef(0);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const part = questionParts[question.part];

  useLeaveWarning(
    phase.name === "recording" || phase.name === "review",
    "Video em vừa quay chưa được lưu. Em vẫn muốn thoát?",
  );

  useEffect(
    () => () => {
      step.current++;
      stopRecorder.current?.();
    },
    [],
  );

  function leaveStep() {
    step.current++;
    stopRecorder.current?.();
    stopRecorder.current = null;
    if (unsavedUrl.current) URL.revokeObjectURL(unsavedUrl.current);
    unsavedUrl.current = null;
    setError(undefined);
    return step.current;
  }

  function review(take: Blob) {
    const url = URL.createObjectURL(take);
    unsavedUrl.current = url;
    setPhase({ name: "review", take, url });
  }

  function reset() {
    leaveStep();
    setPhase({ name: "idle" });
    onBusy(false);
  }

  function fail(problem: unknown) {
    reset();
    setError(recordingMessage(problem));
  }

  // Hỏi quyền camera trước khi đếm giờ chuẩn bị
  async function prepare() {
    const mine = leaveStep();
    setPhase({ name: "opening" });
    onBusy(true);
    try {
      const stream = await openCamera();
      stream.getTracks().forEach((track) => track.stop());
      if (step.current === mine) setPhase({ name: "preparing" });
    } catch (problem) {
      if (step.current === mine) fail(problem);
    }
  }

  async function record() {
    const mine = leaveStep();
    setPhase({ name: "opening" });
    onBusy(true);
    try {
      const stream = await openCamera();
      if (step.current !== mine) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recording = startRecording(stream);
      stopRecorder.current = recording.stop;
      setPhase({ name: "recording", stream });
      const take = await recording.finished;
      if (step.current !== mine) return;
      stopRecorder.current = null;
      keep(take);
      review(take);
      onBusy(false);
    } catch (problem) {
      if (step.current === mine) fail(problem);
    }
  }

  async function handleSave() {
    if (phase.name !== "review") return;
    setSaving(true);
    setError(undefined);
    try {
      await save(phase.take, phase.url);
      unsavedUrl.current = null;
      setPhase({ name: "idle" });
    } catch (problem) {
      setError(recordingMessage(problem));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-accent-dark/20 px-4 py-4">
      <p className="text-sm text-foreground/70">
        <span lang="en">Question {number}.</span> {part.label}
      </p>
      <div className="text-lg font-medium">
        <QuestionCard question={question} pictureUrl={pictureUrl} />
      </div>
      {feedback && (
        <div>
          <FeedbackNote feedback={feedback} />
          <RedoNote feedback={feedback} />
        </div>
      )}
      {notes}

      {phase.name === "idle" && (
        <>
          <p className="text-sm text-foreground/70">
            {part.prepSeconds > 0 &&
              `Em có thể chuẩn bị ${formatDuration(part.prepSeconds)} trước khi nói. `}
            Quay video thấy rõ mặt, nhìn vào camera. Em chỉ liếc ý trong ô nháp,
            không đọc cả bài viết sẵn.
          </p>
          {savedUrl !== undefined && (
            <div>
              <p className="mb-1 text-sm font-medium text-accent-dark">
                ✓ Bài em đã lưu
              </p>
              <TakeVideo src={savedUrl} label={`Bài nói câu ${number}`} />
            </div>
          )}
        </>
      )}

      <p aria-live="polite" className="text-sm font-medium empty:hidden">
        {phase.name === "opening" && "Đang mở camera..."}
        {phase.name === "preparing" && (
          <span className="text-accent-dark">Thời gian chuẩn bị</span>
        )}
        {phase.name === "recording" && (
          <span className="text-red-600">
            ● Đang quay, em nhìn camera và nói đi
          </span>
        )}
        {phase.name === "review" && "Xem lại bài nói của em (chưa lưu):"}
      </p>
      {phase.name === "preparing" && (
        <p className="text-2xl font-semibold text-accent-dark">
          <Countdown seconds={part.prepSeconds} onEnd={record} />
        </p>
      )}
      {phase.name === "recording" && (
        <>
          <CameraPreview stream={phase.stream} />
          <p className="text-2xl font-semibold text-red-600">
            <Elapsed />
          </p>
        </>
      )}
      {phase.name === "review" && (
        <TakeVideo src={phase.url} label={`Video chưa lưu câu ${number}`} />
      )}

      <div className="flex flex-wrap gap-2">
        {phase.name === "idle" && unsavedTake && (
          <button
            type="button"
            onClick={() => review(unsavedTake)}
            className={primary}
          >
            Có video chưa lưu, xem lại
          </button>
        )}
        {phase.name === "idle" && part.prepSeconds > 0 && (
          <button
            type="button"
            disabled={locked}
            onClick={prepare}
            className={primary}
          >
            Bắt đầu chuẩn bị
          </button>
        )}
        {(phase.name === "idle" || phase.name === "preparing") && (
          <button
            type="button"
            disabled={locked}
            onClick={record}
            className={
              phase.name === "idle" &&
              (part.prepSeconds > 0 || savedUrl !== undefined || unsavedTake) &&
              !feedback?.redo
                ? secondary
                : primary
            }
          >
            {phase.name === "idle" && savedUrl !== undefined
              ? feedback?.redo
                ? "Quay lại câu này"
                : "Nói lại"
              : "Quay video trả lời"}
          </button>
        )}
        {phase.name === "recording" && (
          <button
            type="button"
            onClick={() => stopRecorder.current?.()}
            className={primary}
          >
            Nói xong
          </button>
        )}
        {phase.name === "review" && (
          <>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className={primary}
            >
              {saving ? "Đang lưu, đừng đóng trang..." : "Lưu câu này"}
            </button>
            <button
              type="button"
              disabled={saving || locked}
              onClick={record}
              className={secondary}
            >
              Nói lại
            </button>
          </>
        )}
        {phase.name !== "idle" && (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (phase.name === "review") forget();
              reset();
            }}
            className="px-3 py-3 text-sm font-medium text-foreground/70 disabled:opacity-60"
          >
            {phase.name === "review" ? "Bỏ bản này" : "Dừng"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </li>
  );
}

export default function QuestionPractice({
  lessonId,
  folder,
  questions,
  pictureUrls,
  savedUrls,
  feedback: savedFeedback,
  savedNotes,
  aiIdeas,
}: {
  lessonId: string;
  folder: string;
  questions: Question[];
  pictureUrls: Record<string, string>;
  savedUrls: Record<number, string>;
  feedback: Record<number, Feedback>;
  savedNotes: Record<number, string>;
  aiIdeas: boolean;
}) {
  const [saved, setSaved] = useState(savedUrls);
  const { feedback, redo, redoDue, markRetaken } = useFeedback(savedFeedback);
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [unsaved, setUnsaved] = useState<Record<number, Blob>>({});

  useEffect(() => {
    let left = false;
    findTakes(folder, questions.length).then((takes) => {
      if (!left) setUnsaved((before) => ({ ...takes, ...before }));
    });
    return () => {
      left = true;
    };
  }, [folder, questions.length]);

  function forget(index: number) {
    forgetTake(folder, index);
    setUnsaved((before) => {
      const next = { ...before };
      delete next[index];
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <RedoList places={redo} dueAt={redoDue} word="Question" />
      <h2 className="font-medium">
        Các câu hỏi (đã lưu {Object.keys(saved).length}/{questions.length})
      </h2>
      <ol className="flex flex-col gap-4">
        {questions.map((question, index) => (
          <QuestionItem
            key={index}
            number={index + 1}
            question={question}
            pictureUrl={question.image && pictureUrls[question.image]}
            savedUrl={saved[index]}
            unsavedTake={unsaved[index]}
            feedback={feedback[index]}
            notes={
              <IdeaNotes
                lessonId={lessonId}
                index={index}
                savedNotes={savedNotes[index] ?? ""}
                aiIdeas={aiIdeas}
              />
            }
            locked={busyIndex !== null && busyIndex !== index}
            onBusy={(busy) => setBusyIndex(busy ? index : null)}
            save={async (take, url) => {
              await saveTake(lessonId, folder, index, take);
              setSaved((before) => ({ ...before, [index]: url }));
              markRetaken(index);
              forget(index);
            }}
            keep={(take) => {
              keepTake(folder, index, take);
              setUnsaved((before) => ({ ...before, [index]: take }));
            }}
            forget={() => forget(index)}
          />
        ))}
      </ol>
    </div>
  );
}
