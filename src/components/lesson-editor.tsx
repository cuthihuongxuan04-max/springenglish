"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  deleteLesson,
  saveLesson,
  splitSentences,
} from "@/app/teacher/lessons/actions";
import AiSplit from "@/components/ai-split";
import Field, { inputClass } from "@/components/field";
import LessonVideo from "@/components/lesson-video";
import type { PlayerHandle } from "@/components/youtube-player";
import { compressVideo } from "@/lib/compress-video";
import {
  checkVideo,
  needsCompressing,
  removeVideo,
  uploadVideo,
  VideoError,
} from "@/lib/lesson-video";
import { toInputTime } from "@/lib/dates";
import type { VideoSource } from "@/lib/speaking";
import {
  formatTime,
  parseSubtitles,
  readCues,
  youTubeId,
  type Sentence,
} from "@/lib/subtitles";

type Row = Sentence & { key: string };

// Người bấm "Hết câu" luôn chậm hơn tiếng nói một chút, nên câu sau bắt đầu lùi lại
const REACTION_SECONDS = 0.3;
const MIN_SENTENCE_SECONDS = 0.5;

const small = "py-1 text-sm font-medium text-accent-dark disabled:opacity-60";

function toRows(sentences: Sentence[]): Row[] {
  return sentences.map((item, index) => ({ ...item, key: `${index}` }));
}

export default function LessonEditor({
  classId,
  lesson,
  hasRecordings = false,
  aiEnabled,
}: {
  classId: string;
  lesson?: {
    id: string;
    title: string;
    dueAt: string;
    videoId: string | null;
    videoPath: string | null;
    sentences: Sentence[];
  };
  hasRecordings?: boolean;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const player = useRef<PlayerHandle>(null);
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [due, setDue] = useState(lesson ? toInputTime(lesson.dueAt) : "");
  const [fromFile, setFromFile] = useState(Boolean(lesson?.videoPath));
  const [link, setLink] = useState(
    lesson?.videoId ? `https://youtu.be/${lesson.videoId}` : ""
  );
  // Video vừa chọn từ máy, chỉ tải lên khi bấm lưu
  const [picked, setPicked] = useState<{ file: File; url: string }>();
  // Phần trăm đã nén, null là không nén
  const [compressed, setCompressed] = useState<number | null>(null);
  const compressing = useRef<AbortController>(null);
  const [storedPath, setStoredPath] = useState(lesson?.videoPath ?? null);
  const [markFrom, setMarkFrom] = useState(lesson?.sentences.at(-1)?.end ?? 0);
  const [subtitles, setSubtitles] = useState("");
  const [rows, setRows] = useState<Row[]>(toRows(lesson?.sentences ?? []));
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();
  const [splitting, startSplitting] = useTransition();
  const videoId = youTubeId(link);
  let source: VideoSource | null = null;
  if (!fromFile) source = videoId ? { youTubeId: videoId } : null;
  else if (picked) source = { url: picked.url };
  else if (storedPath) source = { path: storedPath };

  function change(key: string, values: Partial<Sentence>) {
    setRows((before) =>
      before.map((row) => (row.key === key ? { ...row, ...values } : row))
    );
  }

  function replaceRows(sentences: Sentence[]) {
    setRows(sentences.map((item) => ({ ...item, key: crypto.randomUUID() })));
    setMarkFrom(sentences[sentences.length - 1].end);
  }

  function splitSubtitles(text: string) {
    const cues = readCues(text);
    if (cues.length === 0) {
      setMessage({
        error:
          "Không thấy thời gian trong phụ đề. Cần file .srt, .vtt hoặc bản chép lời có thời gian của YouTube.",
      });
      return;
    }
    if (
      rows.length > 0 &&
      !window.confirm("Thay toàn bộ các câu bên dưới bằng phụ đề mới?")
    ) {
      return;
    }
    setMessage({});
    if (!aiEnabled) {
      replaceRows(parseSubtitles(text));
      return;
    }
    startSplitting(async () => {
      // AI bận thì vẫn tách theo dấu câu như khi chưa có AI
      const { sentences } = await splitSentences(cues).catch(() => ({
        sentences: undefined,
      }));
      replaceRows(sentences ?? parseSubtitles(text));
      setMessage(
        sentences
          ? { success: `AI đã tách ${sentences.length} câu.` }
          : { error: "AI đang bận nên web tạm tách theo dấu câu." }
      );
    });
  }

  async function pickVideo(original: File) {
    let file = original;
    let url = URL.createObjectURL(file);
    setMessage({});
    try {
      await checkVideo(file, url);
      if (needsCompressing(file)) {
        // Nén ngay lúc chọn, để giờ từng câu được đánh dấu trên đúng bản học sinh sẽ xem
        compressing.current = new AbortController();
        setCompressed(0);
        file = await compressVideo(url, setCompressed, compressing.current.signal);
        URL.revokeObjectURL(url);
        url = URL.createObjectURL(file);
        if (needsCompressing(file)) {
          throw new VideoError("Video nén xong vẫn nặng quá 50 MB. Hãy cắt ngắn bớt.");
        }
      }
    } catch (error) {
      URL.revokeObjectURL(url);
      if (compressing.current?.signal.aborted) return;
      setMessage({
        error:
          error instanceof VideoError ? error.message : "Không mở được video.",
      });
      return;
    } finally {
      setCompressed(null);
    }
    if (picked) URL.revokeObjectURL(picked.url);
    setPicked({ file, url });
  }

  // Đánh dấu theo video đang phát; skip là bỏ đoạn vừa rồi (nhạc, giới thiệu)
  function mark(skip: boolean) {
    const now = Math.round((player.current?.getTime() ?? 0) * 100) / 100;
    if (now - markFrom < MIN_SENTENCE_SECONDS) {
      setMessage({
        error: `Đã đánh dấu tới ${formatTime(markFrom)}. Phát video qua chỗ đó rồi bấm.`,
      });
      return;
    }
    setMessage({});
    if (!skip) {
      setRows([
        ...rows,
        { key: crypto.randomUUID(), text: "", start: markFrom, end: now },
      ]);
    }
    setMarkFrom(
      Math.max(markFrom, Math.round((now - REACTION_SECONDS) * 100) / 100)
    );
  }

  function mergeWithNext(index: number) {
    setRows((before) => {
      const next = before[index + 1];
      const merged = {
        ...before[index],
        text: `${before[index].text} ${next.text}`.trim(),
        end: next.end,
      };
      return [...before.slice(0, index), merged, ...before.slice(index + 2)];
    });
  }

  // Cắt tại con trỏ; thời gian chia theo độ dài chữ, giáo viên nghe rồi chỉnh lại
  function splitAtCursor(index: number) {
    const row = rows[index];
    const input = document.getElementById(
      `sentence-${row.key}`
    ) as HTMLTextAreaElement;
    const first = row.text.slice(0, input.selectionStart).trim();
    const second = row.text.slice(input.selectionStart).trim();
    if (!first || !second) {
      setMessage({
        error: "Bấm vào giữa câu, chỗ muốn cắt, rồi bấm Cắt đôi.",
      });
      return;
    }
    setMessage({});
    const middle =
      Math.round(
        (row.start +
          ((row.end - row.start) * first.length) / row.text.length) *
          100
      ) / 100;
    setRows([
      ...rows.slice(0, index),
      { ...row, text: first, end: middle },
      { key: crypto.randomUUID(), text: second, start: middle, end: row.end },
      ...rows.slice(index + 1),
    ]);
  }

  function save() {
    if (rows.length === 0) {
      setMessage({
        error: "Bài chưa có câu nào. Hãy tách câu từ phụ đề hoặc bấm Hết câu.",
      });
      return;
    }
    if (!source) {
      setMessage({
        error: fromFile ? "Bạn chưa chọn video." : "Link YouTube không đúng.",
      });
      return;
    }
    setMessage({});
    startTransition(async () => {
      try {
        let path = fromFile ? storedPath : null;
        if (fromFile && picked) path = await uploadVideo(picked.file, classId);
        const result = await saveLesson({
          lessonId: lesson?.id ?? null,
          classId,
          title,
          due,
          video: path ? { path } : { link },
          sentences: rows.map(({ text, start, end }, index) => ({
            text: text.trim() || `Câu ${index + 1}`,
            start,
            end,
          })),
        });
        if (result.error) {
          if (path && path !== storedPath) await removeVideo(path);
          setMessage({ error: result.error });
          return;
        }
        if (!lesson) {
          router.push(`/teacher/lessons/${result.id}?email=${result.email}`);
          return;
        }
        if (storedPath && storedPath !== path) await removeVideo(storedPath);
        setStoredPath(path);
        setPicked(undefined);
        setMessage({ success: "Đã lưu bài." });
      } catch (error) {
        // Không xóa video ở đây: mất mạng giữa chừng thì bài có thể đã được lưu
        setMessage({
          error:
            error instanceof VideoError
              ? error.message
              : "Có lỗi xảy ra, vui lòng thử lại.",
        });
      }
    });
  }

  function remove() {
    if (!window.confirm("Xóa bài này? Không khôi phục lại được.")) return;
    startTransition(async () => {
      const result = await deleteLesson(lesson!.id);
      if (result.error) {
        setMessage({ error: result.error });
        return;
      }
      if (storedPath) await removeVideo(storedPath);
      router.push(`/teacher/lessons?class=${classId}`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="Tên bài">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      <Field label="Hạn nộp">
        <input
          type="datetime-local"
          value={due}
          onChange={(event) => setDue(event.target.value)}
          className={inputClass}
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-foreground/80">
          Video
        </legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {[
            { value: false, label: "Link YouTube" },
            { value: true, label: "Tải video từ máy lên" },
          ].map((option) => (
            <label key={option.label} className="flex items-center gap-2 py-1">
              <input
                type="radio"
                name="videoKind"
                checked={fromFile === option.value}
                onChange={() => setFromFile(option.value)}
                className="accent-accent-dark"
              />
              {option.label}
            </label>
          ))}
        </div>
        {fromFile ? (
          <>
            <input
              type="file"
              accept="video/*"
              aria-label="Chọn video"
              disabled={compressed !== null}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) pickVideo(file);
              }}
              className="min-w-0 text-sm"
            />
            <p className="text-sm text-foreground/70">
              Tối đa 200 MB. Video trên 50 MB sẽ được nén nhẹ lại ngay khi chọn,
              mất khoảng bằng độ dài video.
            </p>
            {compressed !== null && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <p className="font-medium text-accent-dark">
                  Đang nén video {compressed}%, hãy giữ trang này mở trên màn
                  hình.
                </p>
                <button
                  type="button"
                  onClick={() => compressing.current?.abort()}
                  className={small}
                >
                  Dừng nén
                </button>
              </div>
            )}
          </>
        ) : (
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            inputMode="url"
            autoComplete="off"
            aria-label="Link YouTube"
            placeholder="https://youtu.be/..."
            className={inputClass}
          />
        )}
      </fieldset>
      {!fromFile && link.trim() && !videoId && (
        <p className="text-sm text-red-600">Link YouTube không đúng.</p>
      )}
      {source && <LessonVideo ref={player} source={source} />}

      {!hasRecordings && source && (
        <div className="flex flex-col gap-3 rounded-2xl bg-background px-4 py-4">
          <p className="font-medium">Cách 1: Phụ đề đã hiện sẵn trong video</p>
          {"youTubeId" in source ? (
            <p className="text-sm text-foreground/70">
              AI không xem được video YouTube. Bạn dán bản chép lời vào Cách 2,
              hoặc tải video từ máy lên.
            </p>
          ) : (
            <AiSplit
              key={"path" in source ? source.path : source.url}
              source={source}
              enabled={aiEnabled}
              replacing={rows.length > 0}
              onDone={replaceRows}
            />
          )}
          <p className="mt-2 text-sm font-medium">Hoặc tự đánh dấu</p>
          <p className="text-sm text-foreground/70">
            Phát video, cứ hết một câu thì bấm Hết câu. Đoạn nhạc hay giới thiệu
            thì bấm Bỏ đoạn vừa rồi. Đã đánh dấu tới {formatTime(markFrom)}.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => mark(false)}
              className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
            >
              Hết câu
            </button>
            <button
              type="button"
              onClick={() => mark(true)}
              className="rounded-full border border-accent-dark/30 px-5 py-3 text-sm font-medium text-accent-dark"
            >
              Bỏ đoạn vừa rồi
            </button>
          </div>
          {message.error && (
            <p className="text-sm text-red-600">{message.error}</p>
          )}
        </div>
      )}

      {!hasRecordings && (
        <div className="flex flex-col gap-3 rounded-2xl bg-background px-4 py-4">
          <p className="font-medium">Cách 2: Có file hoặc bản chép phụ đề</p>
          <Field label="Phụ đề có thời gian">
            <textarea
              value={subtitles}
              onChange={(event) => setSubtitles(event.target.value)}
              rows={5}
              placeholder={"0:01\nHello everyone.\n0:04\nWelcome to my channel."}
              className={inputClass}
            />
          </Field>
          <p className="text-sm text-foreground/70">
            Dán bản chép lời của YouTube (mở phần mô tả video, bấm Hiện bản chép
            lời, rồi chép hết), hoặc chọn file phụ đề .srt, .vtt.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!subtitles.trim() || splitting}
              onClick={() => splitSubtitles(subtitles)}
              className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
            >
              {splitting
                ? "AI đang tách câu..."
                : aiEnabled
                  ? "Để AI tách câu"
                  : "Tách câu"}
            </button>
            <input
              type="file"
              accept=".srt,.vtt,.txt"
              aria-label="Chọn file phụ đề"
              disabled={splitting}
              className="min-w-0 text-sm"
              onChange={async (event) => {
                const input = event.currentTarget;
                const text = await input.files?.[0]?.text();
                input.value = "";
                if (text === undefined) return;
                setSubtitles(text);
                splitSubtitles(text);
              }}
            />
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <div>
          <h2 className="mb-1 font-medium">Các câu ({rows.length})</h2>
          <p className="mb-2 text-sm text-foreground/70">
            Bấm Nghe để kiểm tra video có dừng đúng cuối câu không. Bị cụt thì
            tăng giờ kết thúc thêm 0,2 đến 0,5 giây.
          </p>
          <ol className="flex flex-col divide-y divide-accent-dark/10">
            {rows.map((row, index) => (
              <li key={row.key} className="flex flex-col gap-2 py-3">
                <label
                  htmlFor={`sentence-${row.key}`}
                  className="text-sm text-foreground/70"
                >
                  Câu {index + 1}
                </label>
                <textarea
                  id={`sentence-${row.key}`}
                  lang="en"
                  rows={2}
                  maxLength={1000}
                  value={row.text}
                  placeholder="Lời của câu này (để trống cũng được)"
                  onChange={(event) =>
                    change(row.key, { text: event.target.value })
                  }
                  className={inputClass}
                />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {(["start", "end"] as const).map((name) => (
                    <label
                      key={name}
                      className="flex items-center gap-2 text-sm"
                    >
                      {name === "start" ? "Từ giây" : "đến"}
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={Number.isNaN(row[name]) ? "" : row[name]}
                        onChange={(event) =>
                          change(row.key, { [name]: event.target.valueAsNumber })
                        }
                        className={`${inputClass} w-24 px-2 py-1`}
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    disabled={!(row.end > row.start)}
                    onClick={() => player.current?.playRange(row.start, row.end)}
                    className={small}
                  >
                    ▶ Nghe
                  </button>
                  {!hasRecordings && (
                    <>
                      <button
                        type="button"
                        onClick={() => splitAtCursor(index)}
                        className={small}
                      >
                        Cắt đôi
                      </button>
                      {index + 1 < rows.length && (
                        <button
                          type="button"
                          onClick={() => mergeWithNext(index)}
                          className={small}
                        >
                          Gộp câu dưới
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setRows(rows.filter((item) => item.key !== row.key))
                        }
                        className={`${small} text-red-600`}
                      >
                        Bỏ câu
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={pending || compressed !== null}
          onClick={save}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending
            ? picked && fromFile
              ? "Đang tải video lên, đừng đóng trang..."
              : "Đang xử lý..."
            : lesson
              ? "Lưu thay đổi"
              : "Giao bài"}
        </button>
        {lesson && !hasRecordings && (
          <button
            type="button"
            disabled={pending}
            onClick={remove}
            className="text-sm font-medium text-red-600 disabled:opacity-60"
          >
            Xóa bài
          </button>
        )}
      </div>
      <p aria-live="polite" className="text-sm empty:hidden">
        {message.error && <span className="text-red-600">{message.error}</span>}
        {message.success && (
          <span className="text-accent-dark">{message.success}</span>
        )}
      </p>
    </div>
  );
}
