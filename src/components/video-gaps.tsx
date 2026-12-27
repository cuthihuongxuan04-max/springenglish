"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import YouTubePlayer, { type PlayerHandle } from "@/components/youtube-player";
import type { Question } from "@/lib/answer-key";
import { formatTime } from "@/lib/subtitles";
import { useAnswers } from "@/lib/use-answers";
import { SLOT, type Sheet } from "@/lib/worksheet";

const SLOW_RATE = 0.75;
const control =
  "rounded-full border border-accent-dark/30 px-3 py-1.5 font-medium text-accent-dark";

// Video một bên, lời của video một bên. slot(n) vẽ chỗ trống thứ n.
function VideoLines({
  sheet,
  slot,
  showVideo = true,
  player,
}: {
  sheet: Sheet;
  slot: (index: number) => ReactNode;
  showVideo?: boolean;
  player?: React.RefObject<PlayerHandle | null>;
}) {
  const own = useRef<PlayerHandle>(null);
  const ref = player ?? own;
  const [current, setCurrent] = useState(-1);
  const [isSlow, setIsSlow] = useState(false);
  const { id, lines } = sheet.video!;
  // Số thứ tự chỗ trống đầu tiên của từng câu
  const parts = sheet.blocks.map((block) => String(block).split(SLOT));
  const firstOf = (line: number) =>
    parts.slice(0, line).reduce((sum, part) => sum + part.length - 1, 0);

  const list = (
    <ol lang="en" className="flex flex-col gap-1">
      {parts.map((part, line) => {
        const { start, end } = lines[line];
        return (
          <li
            key={line}
            className={`flex gap-3 rounded-xl px-2 py-1 ${
              showVideo && line === current ? "bg-accent/40" : ""
            }`}
          >
            {showVideo && (
              <button
                type="button"
                onClick={() => ref.current?.playRange(start, end)}
                aria-label={`Nghe câu ở ${formatTime(start)}`}
                className="shrink-0 self-start text-sm font-medium leading-8 text-accent-dark"
              >
                ▶ {formatTime(start)}
              </button>
            )}
            <p className="min-w-0 break-words leading-8">
              {part.map((text, i) => (
                <span key={i}>
                  {text}
                  {i < part.length - 1 && slot(firstOf(line) + i)}
                </span>
              ))}
            </p>
          </li>
        );
      })}
    </ol>
  );
  if (!showVideo) return list;

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div className="sticky top-0 z-10 flex flex-col gap-2 bg-card pb-2 lg:top-4 lg:bg-transparent">
        <YouTubePlayer
          bare
          ref={ref}
          videoId={id}
          onTime={(time) => {
            const line = lines.findLastIndex(({ start }) => time >= start);
            if (line !== current) setCurrent(line);
          }}
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => ref.current?.toggle?.()}
            className={control}
          >
            Phát/Dừng
          </button>
          <button
            type="button"
            onClick={() => ref.current?.back?.(5)}
            className={control}
          >
            Lùi 5s
          </button>
          <button
            type="button"
            aria-pressed={isSlow}
            onClick={() => {
              setIsSlow(!isSlow);
              ref.current?.setRate(isSlow ? 1 : SLOW_RATE);
            }}
            className={
              isSlow
                ? "rounded-full border border-accent-dark bg-accent-dark px-3 py-1.5 font-medium text-white"
                : control
            }
          >
            Chậm
          </button>
        </div>
      </div>
      {list}
    </div>
  );
}

// Học sinh xem video và điền từ. Bấm Enter thì sang chỗ trống sau, sang câu khác thì video
// phát tiếp tới hết câu đó.
export function VideoGapForm({
  sheet,
  questions,
  answers: submitted,
  draftKey,
}: {
  sheet: Sheet;
  questions: Question[];
  answers?: string[] | null;
  draftKey: string;
}) {
  const player = useRef<PlayerHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const { answers, change } = useAnswers(questions.length, submitted, draftKey);
  const lineOf = sheet.blocks.flatMap((block, line) =>
    Array.from({ length: String(block).split(SLOT).length - 1 }, () => line),
  );
  const done = answers.filter((answer) => answer.trim()).length;

  function handleKey(event: KeyboardEvent, index: number) {
    // Bấm Enter trong một ô không được nộp luôn cả bài. Đang gõ dở dấu thì bỏ qua.
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const next = root.current?.querySelector<HTMLInputElement>(
      `[data-gap="${index + 1}"]`,
    );
    if (!next) return;
    next.focus();
    const { lines } = sheet.video!;
    const [from, to] = [lineOf[index], lineOf[index + 1]];
    if (to > from) {
      player.current?.playRange(lines[from + 1].start, lines[to].end);
    }
  }

  return (
    <div ref={root} className="flex flex-col gap-4">
      <p className="text-sm text-foreground/70">
        Bấm ▶ để nghe lại một câu. Điền xong bấm Enter để sang chỗ sau.
      </p>
      <VideoLines
        sheet={sheet}
        player={player}
        slot={(index) => (
          <span className="whitespace-nowrap">
            <b className="text-sm text-accent-dark">({index + 1})</b>
            <input
              data-gap={index}
              aria-label={`Chỗ trống ${index + 1}`}
              value={answers[index]}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              onChange={(event) => change(index, event.target.value)}
              onKeyDown={(event) => handleKey(event, index)}
              style={{
                width: `${Math.min(24, Math.max(9, answers[index].length + 3))}ch`,
              }}
              className="mx-1 max-w-full rounded-lg border border-accent-dark/40 bg-card px-2 py-0.5 text-base leading-6 outline-none focus:border-accent-dark"
            />
          </span>
        )}
      />
      {answers.map((answer, index) => (
        <input key={index} type="hidden" name="answer" value={answer} />
      ))}
      <p
        className={`text-sm font-medium ${done < answers.length ? "text-red-600" : "text-accent-dark"}`}
      >
        Đã điền {done}/{answers.length} chỗ
      </p>
    </div>
  );
}

// Bài đã chấm: đúng màu xanh, sai màu đỏ, kèm đáp án nếu được xem
export function VideoGapReview({
  sheet,
  answers,
  results,
  answerKey,
  showVideo,
}: {
  sheet: Sheet;
  answers: string[];
  results: (boolean | null)[] | null;
  answerKey?: string[][];
  showVideo?: boolean;
}) {
  return (
    <VideoLines
      sheet={sheet}
      showVideo={showVideo}
      slot={(index) => {
        const right = results?.[index] === true;
        const accepted = answerKey?.[index] ?? [];
        return (
          <span className="mx-1">
            <b className={right ? "text-accent-dark" : "text-red-600"}>
              {answers[index]?.trim() || "(bỏ trống)"}
              {right ? " ✓" : " ✗"}
            </b>
            {!right && accepted.length > 0 && (
              <span className="text-accent-dark">
                {" "}
                (đáp án: {accepted.join(" / ")})
              </span>
            )}
          </span>
        );
      }}
    />
  );
}
