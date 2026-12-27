"use client";

import { useEffect, useRef, useState } from "react";
import FeedbackNote, { RedoNote } from "@/components/feedback-note";
import LessonVideo from "@/components/lesson-video";
import RedoList, { useFeedback } from "@/components/redo-list";
import { CameraPreview, TakeVideo } from "@/components/take-video";
import type { PlayerHandle } from "@/components/youtube-player";
import { useLeaveWarning } from "@/lib/leave-warning";
import { openCamera, startRecording } from "@/lib/recorder";
import { recordingMessage, saveTake } from "@/lib/save-take";
import type { Feedback, VideoSource } from "@/lib/speaking";
import { formatTime, type Sentence } from "@/lib/subtitles";
import { findTakes, forgetTake, keepTake } from "@/lib/unsaved-takes";

type Phase =
  | { name: "listening" }
  | { name: "model"; index: number }
  | { name: "opening"; index: number }
  | { name: "recording"; index: number; stream: MediaStream }
  | { name: "review"; index: number; take: Blob; url: string }
  | { name: "finished" };

const primary =
  "rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60";
const secondary =
  "rounded-full border border-accent-dark/30 px-5 py-3 text-sm font-medium text-accent-dark disabled:opacity-60";

export default function SpeakingPractice({
  lessonId,
  folder,
  video,
  sentences,
  savedUrls,
  feedback: savedFeedback,
}: {
  lessonId: string;
  folder: string;
  video: VideoSource;
  sentences: Sentence[];
  savedUrls: Record<number, string>;
  feedback: Record<number, Feedback>;
}) {
  const top = useRef<HTMLDivElement>(null);
  const player = useRef<PlayerHandle>(null);
  const stopRecorder = useRef<() => void>(null);
  // Link nghe thử của bản chưa lưu, bỏ đi thì phải giải phóng
  const unsavedUrl = useRef<string>(null);
  // Mỗi lần chuyển bước thì tăng lên, để việc đang chờ của bước cũ tự bỏ qua
  const step = useRef(0);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(-1);
  const [phase, setPhase] = useState<Phase>({ name: "listening" });
  const [saved, setSaved] = useState(savedUrls);
  const { feedback, redo, redoDue, markRetaken } = useFeedback(savedFeedback);
  const [saving, setSaving] = useState(false);
  // Bản đã quay mà chưa bấm lưu, còn giữ trên máy của em
  const [unsaved, setUnsaved] = useState<Record<number, Blob>>({});
  const [error, setError] = useState<string>();

  const savedCount = Object.keys(saved).length;
  const index = "index" in phase ? phase.index : -1;
  const current = sentences[index];
  // Đang quay lại câu cần sửa thì chỉ sang câu cần sửa tiếp theo
  const following = redo.includes(index)
    ? redo.find((place) => place !== index)
    : index + 1 < sentences.length
      ? index + 1
      : undefined;

  useLeaveWarning(
    phase.name === "recording" || phase.name === "review",
    "Video em vừa quay chưa được lưu. Em vẫn muốn thoát?",
  );

  useEffect(() => {
    let left = false;
    findTakes(folder, sentences.length).then((takes) => {
      if (!left) setUnsaved((before) => ({ ...takes, ...before }));
    });
    return () => {
      left = true;
    };
  }, [folder, sentences.length]);

  useEffect(
    () => () => {
      step.current++;
      stopRecorder.current?.();
    },
    [],
  );

  function leaveStep() {
    step.current++;
    player.current?.stop();
    stopRecorder.current?.();
    stopRecorder.current = null;
    if (unsavedUrl.current) URL.revokeObjectURL(unsavedUrl.current);
    unsavedUrl.current = null;
    setError(undefined);
    return step.current;
  }

  function showError(problem: unknown) {
    setError(recordingMessage(problem));
  }

  // Bấm bắt đầu thì hỏi quyền camera trước, để không bị ngắt giữa lúc nghe
  async function start(next: number) {
    const mine = leaveStep();
    setPhase({ name: "opening", index: next });
    try {
      const stream = await openCamera();
      stream.getTracks().forEach((track) => track.stop());
    } catch (problem) {
      if (step.current === mine) {
        setPhase({ name: "listening" });
        showError(problem);
      }
      return;
    }
    if (step.current !== mine) return;
    top.current?.scrollIntoView({ block: "start" });
    playModel(next);
  }

  function playModel(next: number) {
    const mine = step.current;
    setPhase({ name: "model", index: next });
    player.current?.playRange(
      sentences[next].start,
      sentences[next].end,
      () => {
        if (step.current === mine) record(next);
      },
    );
  }

  function review(next: number, take: Blob) {
    const url = URL.createObjectURL(take);
    unsavedUrl.current = url;
    setPhase({ name: "review", index: next, take, url });
  }

  function forget(place: number) {
    forgetTake(folder, place);
    setUnsaved((before) => {
      const next = { ...before };
      delete next[place];
      return next;
    });
  }

  async function record(next: number) {
    const mine = leaveStep();
    setPhase({ name: "opening", index: next });
    try {
      const stream = await openCamera();
      if (step.current !== mine) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recording = startRecording(stream);
      stopRecorder.current = recording.stop;
      setPhase({ name: "recording", index: next, stream });
      const take = await recording.finished;
      if (step.current !== mine) return;
      stopRecorder.current = null;
      keepTake(folder, next, take);
      setUnsaved((before) => ({ ...before, [next]: take }));
      review(next, take);
    } catch (problem) {
      if (step.current !== mine) return;
      setPhase({ name: "listening" });
      showError(problem);
    }
  }

  async function save() {
    if (phase.name !== "review") return;
    setSaving(true);
    setError(undefined);
    try {
      await saveTake(lessonId, folder, phase.index, phase.take);
      unsavedUrl.current = null;
      forget(phase.index);
      setSaved((before) => ({ ...before, [phase.index]: phase.url }));
      markRetaken(phase.index);
      step.current++;
      if (following !== undefined) playModel(following);
      else if (redo.length > 0) setPhase({ name: "listening" });
      else setPhase({ name: "finished" });
    } catch (problem) {
      showError(problem);
    } finally {
      setSaving(false);
    }
  }

  function backToListening() {
    leaveStep();
    setPhase({ name: "listening" });
  }

  const firstUnsaved = sentences.findIndex((_, i) => !(i in saved));

  return (
    <div ref={top} className="flex scroll-mt-4 flex-col gap-4">
      <RedoList places={redo} dueAt={redoDue} word="Câu" />
      <div className="mx-auto w-full max-w-3xl">
        <LessonVideo
          ref={player}
          source={video}
          onReady={() => setReady(true)}
          onTime={setTime}
        />
      </div>

      <div className="rounded-2xl bg-background px-4 py-4">
        {phase.name === "listening" && (
          <div className="flex flex-col items-start gap-3">
            <ol className="list-decimal pl-5 text-sm">
              <li>Nghe video nhiều lần cho quen.</li>
              <li>
                Bấm nút bên dưới. Hết mỗi câu video tự dừng và camera tự bật để
                quay em nói lại.
              </li>
              <li>Xem lại bài mình, nói lại đến khi ưng thì bấm lưu.</li>
            </ol>
            <button
              type="button"
              disabled={!ready}
              onClick={() => start(redo[0] ?? Math.max(firstUnsaved, 0))}
              className={primary}
            >
              {redo.length > 0
                ? `Quay lại câu ${redo[0] + 1}`
                : savedCount > 0 && firstUnsaved > 0
                  ? `Nói tiếp từ câu ${firstUnsaved + 1}`
                  : "Bắt đầu nói và quay video"}
            </button>
          </div>
        )}

        {phase.name === "finished" && (
          <div className="flex flex-col items-start gap-3">
            <p className="font-medium text-accent-dark">
              Em đã tới câu cuối. Đã lưu {savedCount}/{sentences.length} câu.
            </p>
            <button
              type="button"
              onClick={backToListening}
              className={secondary}
            >
              Nghe lại video
            </button>
          </div>
        )}

        {current && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-foreground/70">
              Câu {index + 1}/{sentences.length}
            </p>
            <p lang="en" className="break-words text-lg font-medium">
              {current.text}
            </p>
            {feedback[index] && <FeedbackNote feedback={feedback[index]} />}
            <p aria-live="polite" className="text-sm font-medium">
              {phase.name === "model" && (
                <span className="text-accent-dark">
                  Nghe câu mẫu, hết câu sẽ tự quay...
                </span>
              )}
              {phase.name === "opening" && "Đang mở camera..."}
              {phase.name === "recording" && (
                <span className="text-red-600">● Đang quay, em nói đi</span>
              )}
              {phase.name === "review" && "Xem lại bài nói của em:"}
            </p>
            {phase.name === "recording" && (
              <CameraPreview stream={phase.stream} />
            )}
            {phase.name === "review" && (
              <TakeVideo
                src={phase.url}
                label={`Video chưa lưu câu ${index + 1}`}
              />
            )}
            <div className="flex flex-wrap gap-2">
              {phase.name === "model" && (
                <>
                  <button
                    type="button"
                    onClick={() => record(index)}
                    className={primary}
                  >
                    Quay luôn
                  </button>
                  <button
                    type="button"
                    onClick={() => playModel(index)}
                    className={secondary}
                  >
                    Nghe lại câu
                  </button>
                </>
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
                    onClick={save}
                    className={primary}
                  >
                    {saving
                      ? "Đang lưu..."
                      : following !== undefined
                        ? "Lưu, sang câu tiếp"
                        : redo.length > 0
                          ? "Lưu câu này"
                          : "Lưu câu cuối"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => record(index)}
                    className={secondary}
                  >
                    Nói lại
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      player.current?.playRange(current.start, current.end)
                    }
                    className={secondary}
                  >
                    Nghe câu mẫu
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (phase.name === "review") forget(index);
                  backToListening();
                }}
                className="px-3 py-3 text-sm font-medium text-foreground/70 disabled:opacity-60"
              >
                {phase.name === "review" ? "Bỏ bản này" : "Dừng luyện"}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>

      <div>
        <h2 className="mb-2 font-medium">
          Từng câu (đã lưu {savedCount}/{sentences.length})
        </h2>
        <ol className="flex flex-col divide-y divide-accent-dark/10">
          {sentences.map((sentence, i) => {
            const speaking =
              i === index ||
              (index === -1 && time >= sentence.start && time < sentence.end);
            return (
              <li key={i} className="flex flex-col gap-2 py-3">
                <p
                  lang="en"
                  className={`break-words ${speaking ? "font-medium text-accent-dark" : ""}`}
                >
                  <span className="mr-2 text-sm text-foreground/70">
                    {formatTime(sentence.start)}
                  </span>
                  {sentence.text}
                </p>
                {feedback[i] && (
                  <div>
                    <FeedbackNote feedback={feedback[i]} />
                    <RedoNote feedback={feedback[i]} />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-accent-dark">
                  <button
                    type="button"
                    disabled={!ready || saving}
                    onClick={() => {
                      backToListening();
                      player.current?.playRange(sentence.start, sentence.end);
                    }}
                    className="py-1 disabled:opacity-60"
                  >
                    ▶ Nghe câu này
                  </button>
                  <button
                    type="button"
                    disabled={!ready || saving}
                    onClick={() => start(i)}
                    className="py-1 disabled:opacity-60"
                  >
                    {feedback[i]?.redo
                      ? "Quay lại câu này"
                      : i in saved
                        ? "✓ Đã lưu, nói lại"
                        : "Quay câu này"}
                  </button>
                  {unsaved[i] && i !== index && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        leaveStep();
                        review(i, unsaved[i]);
                        top.current?.scrollIntoView({ block: "start" });
                      }}
                      className="py-1 text-orange-700 disabled:opacity-60"
                    >
                      Có video chưa lưu, xem lại
                    </button>
                  )}
                </div>
                {i in saved && (
                  <TakeVideo src={saved[i]} label={`Bài nói câu ${i + 1}`} />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
