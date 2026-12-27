"use client";

import { useEffect, useRef, useState } from "react";
import Field, { inputClass } from "@/components/field";
import YouTubePlayer, { type PlayerHandle } from "@/components/youtube-player";
import type { KeyItem } from "@/lib/answer-key";
import {
  cutLongSentences,
  formatTime,
  parseSubtitles,
  youTubeId,
} from "@/lib/subtitles";
import {
  buildVideoSheet,
  countGaps,
  editLine,
  lineText,
  MAX_GAPS,
  readVideoSheet,
  suggestGaps,
  toGapLines,
  type GapLevel,
  type GapLine,
  type GapWord,
} from "@/lib/video-gaps";
import type { Sheet } from "@/lib/worksheet";

const levelLabels: Record<GapLevel, string> = {
  few: "Đục ít",
  medium: "Đục vừa",
  many: "Đục nhiều",
};
const small = "py-1 text-sm font-medium text-accent-dark";

// Giáo viên dán link YouTube và bản chép lời, web đục sẵn vài từ, giáo viên bấm vào từ để
// đục thêm hoặc bỏ. Gửi đi giống bài làm trên web nên chấm điểm, nhắc hạn như bài tập khác.
export default function VideoGapField({
  initial = null,
  answersOnly = false,
}: {
  initial?: { sheet: Sheet; key: KeyItem[] } | null;
  // Đã có học sinh nộp thì chỉ thêm được đáp án khác
  answersOnly?: boolean;
}) {
  const player = useRef<PlayerHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const [link, setLink] = useState(
    initial?.sheet.video ? `https://youtu.be/${initial.sheet.video.id}` : "",
  );
  const [subtitles, setSubtitles] = useState("");
  const [lines, setLines] = useState<GapLine[]>(() =>
    initial ? readVideoSheet(initial.sheet, initial.key) : [],
  );
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const videoId = youTubeId(link);
  const total = countGaps(lines);

  // Giao bài xong form được xóa trắng thì phần này cũng phải trống lại
  useEffect(() => {
    if (initial) return;
    const form = root.current?.closest("form");
    const reset = () => {
      setLink("");
      setSubtitles("");
      setLines([]);
      setError(undefined);
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [initial]);

  function make(text: string) {
    const sentences = cutLongSentences(parseSubtitles(text));
    if (sentences.length === 0) {
      setError(
        "Không thấy thời gian trong bản chép lời. Bạn chép cả cột thời gian nhé.",
      );
      return;
    }
    if (
      lines.length > 0 &&
      !window.confirm("Thay các câu bên dưới bằng bản chép lời mới?")
    ) {
      return;
    }
    setError(undefined);
    setEditing(null);
    setLines(suggestGaps(toGapLines(sentences), "medium"));
  }

  const changeLine = (index: number, line: GapLine) =>
    setLines(lines.map((old, i) => (i === index ? line : old)));

  const changeWord = (index: number, at: number, values: Partial<GapWord>) =>
    changeLine(index, {
      ...lines[index],
      words: lines[index].words.map((word, i) =>
        i === at ? { ...word, ...values } : word,
      ),
    });

  const built =
    videoId && total > 0 && total <= MAX_GAPS
      ? buildVideoSheet(videoId, lines)
      : null;
  const value = built && {
    // Đã có em nộp thì đề phải giữ y nguyên
    sheet: answersOnly && initial ? initial.sheet : built.sheet,
    key: built.key,
  };

  return (
    <div ref={root} className="flex flex-col gap-4">
      <input
        type="hidden"
        name="worksheet"
        value={value ? JSON.stringify(value) : ""}
      />
      {!answersOnly && (
        <>
          <Field label="Link YouTube">
            <input
              value={link}
              onChange={(event) => setLink(event.target.value)}
              inputMode="url"
              autoComplete="off"
              placeholder="https://youtu.be/..."
              className={inputClass}
            />
          </Field>
          {link.trim() && !videoId && (
            <p className="text-sm text-red-600">Link YouTube không đúng.</p>
          )}
        </>
      )}
      {videoId && (
        <div className="max-w-md">
          <YouTubePlayer key={videoId} ref={player} videoId={videoId} />
        </div>
      )}
      {!answersOnly && (
        <>
          <Field label="Bản chép lời có thời gian">
            <textarea
              value={subtitles}
              onChange={(event) => setSubtitles(event.target.value)}
              rows={5}
              placeholder={
                "0:01\nHello everyone.\n0:04\nWelcome to my channel."
              }
              className={inputClass}
            />
          </Field>
          <p className="text-sm text-foreground/70">
            Mở video trên YouTube, mở phần mô tả, bấm Hiện bản chép lời, chép
            hết rồi dán vào đây. Hoặc chọn file phụ đề .srt, .vtt.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!subtitles.trim()}
              onClick={() => make(subtitles)}
              className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
            >
              Đục từ
            </button>
            <input
              type="file"
              accept=".srt,.vtt,.txt"
              aria-label="Chọn file phụ đề"
              className="min-w-0 text-sm"
              onChange={async (event) => {
                const input = event.currentTarget;
                const text = await input.files?.[0]?.text();
                input.value = "";
                if (text === undefined) return;
                setSubtitles(text);
                make(text);
              }}
            />
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {lines.length > 0 && (
        <div className="flex flex-col gap-3">
          <p aria-live="polite" className="text-sm font-medium">
            <span className="text-accent-dark">Đã đục {total} từ.</span>{" "}
            {!answersOnly && "Bấm vào từ để đục hoặc bỏ."}
            {total > MAX_GAPS && (
              <span className="text-red-600">
                {" "}
                Tối đa {MAX_GAPS} từ, bạn bỏ bớt nhé.
              </span>
            )}
          </p>
          {!answersOnly && (
            <div className="flex flex-wrap gap-2 text-sm">
              {(Object.keys(levelLabels) as GapLevel[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setLines(suggestGaps(lines, level))}
                  className="rounded-full bg-background px-4 py-2 font-medium text-accent-dark"
                >
                  {levelLabels[level]}
                </button>
              ))}
            </div>
          )}
          <ol className="max-h-[70vh] divide-y divide-accent-dark/10 overflow-y-auto rounded-2xl border border-accent-dark/20 px-4">
            {lines.map((line, index) => (
              <li key={index} className="flex gap-3 py-2">
                <button
                  type="button"
                  onClick={() =>
                    player.current?.playRange(line.start, line.end)
                  }
                  aria-label={`Nghe từ ${formatTime(line.start)}`}
                  className={`${small} shrink-0 self-start`}
                >
                  ▶ {formatTime(line.start)}
                </button>
                <div className="min-w-0 flex-1">
                  {editing === index ? (
                    <textarea
                      lang="en"
                      rows={2}
                      maxLength={1000}
                      autoFocus
                      aria-label="Sửa chữ của câu này"
                      defaultValue={lineText(line)}
                      onBlur={(event) => {
                        if (event.target.value.trim()) {
                          changeLine(index, editLine(line, event.target.value));
                        }
                        setEditing(null);
                      }}
                      className={`${inputClass} w-full`}
                    />
                  ) : (
                    <p lang="en" className="break-words leading-8">
                      {line.words.map((word, at) =>
                        !word.isWord ? (
                          word.text
                        ) : answersOnly ? (
                          <span
                            key={at}
                            className={
                              word.isGap
                                ? "rounded-md bg-accent px-1 font-bold"
                                : ""
                            }
                          >
                            {word.text}
                          </span>
                        ) : (
                          <button
                            key={at}
                            type="button"
                            aria-pressed={word.isGap}
                            onClick={() =>
                              changeWord(index, at, { isGap: !word.isGap })
                            }
                            className={`rounded-md px-0.5 ${
                              word.isGap
                                ? "bg-accent-dark px-1 font-bold text-white"
                                : "hover:bg-accent/50"
                            }`}
                          >
                            {word.text}
                          </button>
                        ),
                      )}
                    </p>
                  )}
                  {!answersOnly && (
                    <div className="flex gap-4">
                      <button
                        type="button"
                        onClick={() => setEditing(index)}
                        className={small}
                      >
                        Sửa chữ
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLines(lines.filter((_, i) => i !== index))
                        }
                        className={`${small} text-red-600`}
                      >
                        Bỏ câu
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {total > 0 && (
            <details className="text-sm" open={answersOnly}>
              <summary className="cursor-pointer font-medium text-accent-dark">
                Thêm đáp án khác cũng đúng
              </summary>
              <p className="my-2 text-foreground/70">
                Ví dụ từ 20 thì ghi thêm twenty. Nhiều đáp án cách nhau bằng dấu
                /.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {lines.flatMap((line, index) =>
                  line.words.map((word, at) =>
                    word.isGap ? (
                      <label
                        key={`${index}-${at}`}
                        className="flex items-center gap-2"
                      >
                        <span className="w-28 shrink-0 break-words font-medium">
                          {word.text}
                        </span>
                        <input
                          value={word.also}
                          maxLength={200}
                          autoComplete="off"
                          onChange={(event) =>
                            changeWord(index, at, { also: event.target.value })
                          }
                          className={`${inputClass} min-w-0 flex-1 px-2 py-1`}
                        />
                      </label>
                    ) : null,
                  ),
                )}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
