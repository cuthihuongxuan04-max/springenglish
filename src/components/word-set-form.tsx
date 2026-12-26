"use client";

import { useRouter } from "next/navigation";
import {
  useContext,
  useRef,
  useState,
  useTransition,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import { saveWordSet } from "@/app/student/vocabulary/actions";
import Field, { inputClass } from "@/components/field";
import { ImageButton, ImagesContext, imageKey } from "@/components/word-images";
import { lookUp } from "@/lib/dictionary";
import {
  completeWords,
  MAX_WORDS,
  parseVocabLine,
  type VocabSet,
  type VocabWord,
} from "@/lib/vocab";

// image: ảnh vừa chọn, bấm Lưu bộ từ mới gửi đi
type Row = VocabWord & { key: number; image?: { file: File; url: string } };

// Học sinh tự tạo bộ từ: mỗi dòng một thẻ, bỏ trống nghĩa thì web tra giúp.
// Phải nằm trong WordImages để chọn được ảnh.
export default function WordSetForm({
  classId,
  set,
}: {
  classId: string;
  set?: VocabSet;
}) {
  const router = useRouter();
  const images = useContext(ImagesContext)!;
  const nextKey = useRef(1000);
  const [title, setTitle] = useState(set?.title ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    (set?.words ?? Array.from({ length: 4 }, () => empty)).map((word, key) => ({
      ...word,
      key,
    })),
  );
  const [problems, setProblems] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  const change = (key: number, next: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...next } : row)),
    );
  const withKeys = (words: VocabWord[]): Row[] =>
    words.map((word) => ({ ...word, key: nextKey.current++ }));

  // Gõ xong từ thì điền sẵn nghĩa, em sửa lại được
  async function suggest({ key, word, meaning }: Row) {
    const typed = word.trim().toLowerCase();
    if (!typed || meaning.trim()) return;
    const entry = await lookUp(typed).catch(() => null);
    if (entry?.word !== typed) return;
    setRows((current) =>
      current.map((row) =>
        row.key === key &&
        row.word.trim().toLowerCase() === typed &&
        !row.meaning.trim()
          ? {
              ...row,
              ipa: entry.ipa,
              meaning: entry.meanings.join("; ").slice(0, 500),
            }
          : row,
      ),
    );
  }

  // Dán cả danh sách vào một ô thì tách ra thành nhiều thẻ
  function handlePaste(event: ClipboardEvent, key: number) {
    const text = event.clipboardData.getData("text/plain").trim();
    if (!/[\n\t]/.test(text)) return;
    event.preventDefault();
    const words = text
      .split("\n")
      .flatMap((line) => parseVocabLine(line.normalize("NFC")) ?? []);
    const added = withKeys(words);
    setRows((current) =>
      current.flatMap((row) =>
        row.key !== key
          ? [row]
          : row.word || row.meaning
            ? [row, ...added]
            : added,
      ),
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setProblems([]);
    startTransition(async () => {
      try {
        const filled = rows
          .map(({ word, ipa, meaning }) => ({
            word: word.normalize("NFC").replace(/\s+/g, " ").trim(),
            ipa,
            meaning: meaning.normalize("NFC").trim(),
          }))
          .filter(({ word, meaning }) => word || meaning);
        const { words, problems } = await completeWords(
          filled.filter(({ word }) => word),
        );
        for (const { word, meaning } of filled) {
          if (!word)
            problems.push(`Nghĩa "${meaning.slice(0, 30)}" chưa có từ`);
        }
        if (filled.length === 0) problems.push("Em thêm ít nhất một từ nhé");
        if (problems.length > 0) return setProblems(problems);
        // Gửi ảnh trước, ảnh nào hỏng thì em còn ở đây để chọn lại
        const failed = await Promise.all(
          rows.map(async ({ key, word, image }) => {
            if (!word.trim() || !image) return [];
            try {
              await images.change(word, image.file);
              change(key, { image: undefined });
              return [];
            } catch {
              return [`Chưa lưu được ảnh của "${word}", em thử lại nhé`];
            }
          }),
        );
        if (failed.flat().length > 0) return setProblems(failed.flat());
        const result = await saveWordSet({ id: set?.id ?? null, title, words });
        if (result.id) {
          router.push(`/student/vocabulary/mine/${result.id}?class=${classId}`);
        } else setProblems([result.error ?? "Không lưu được bộ từ"]);
      } catch {
        setProblems(["Có lỗi xảy ra, em thử lại nhé"]);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <Field label="Tên bộ từ">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      <p className="text-sm text-foreground/70">
        Để trống nghĩa thì web tra giúp. Em cũng dán được cả danh sách vào ô từ.
      </p>
      <ul className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <li
            key={row.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-2xl bg-background p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto_auto]"
          >
            <input
              value={row.word}
              onChange={(event) =>
                // Đổi từ thì phiên âm cũ không còn đúng
                change(row.key, { word: event.target.value, ipa: "" })
              }
              onBlur={() => suggest(row)}
              onPaste={(event) => handlePaste(event, row.key)}
              maxLength={100}
              lang="en"
              autoComplete="off"
              autoCapitalize="none"
              aria-label={`Từ ${index + 1}`}
              placeholder="Từ tiếng Anh"
              className={inputClass}
            />
            <input
              value={row.meaning}
              onChange={(event) =>
                change(row.key, { meaning: event.target.value })
              }
              maxLength={500}
              autoComplete="off"
              aria-label={`Nghĩa ${index + 1}`}
              placeholder="Nghĩa"
              className={`${inputClass} max-sm:row-start-2`}
            />
            <ImageButton
              word={row.word.trim()}
              url={row.image?.url ?? images.urls[imageKey(row.word)]}
              onChange={async (file) => {
                if (file) {
                  const image = { file, url: URL.createObjectURL(file) };
                  change(row.key, { image });
                } else if (row.image) change(row.key, { image: undefined });
                else await images.change(row.word);
              }}
            />
            <button
              type="button"
              aria-label={`Xóa dòng ${index + 1}`}
              onClick={() =>
                setRows((current) =>
                  current.filter(({ key }) => key !== row.key),
                )
              }
              className="size-11 rounded-full text-xl max-sm:col-start-2 max-sm:row-start-1 text-foreground/60 hover:bg-card hover:text-red-600"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {problems.length > 0 && (
        <ul role="alert" className="text-sm text-red-600">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3 text-sm font-medium">
        <button
          type="button"
          disabled={rows.length >= MAX_WORDS}
          onClick={() =>
            setRows((current) => [...current, ...withKeys([empty])])
          }
          className="rounded-full border border-accent-dark/30 px-5 py-3 text-accent-dark disabled:opacity-60"
        >
          Thêm từ
        </button>
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-accent-dark px-7 py-3 text-white disabled:opacity-60"
        >
          {pending ? "Đang lưu..." : "Lưu bộ từ"}
        </button>
      </div>
    </form>
  );
}

const empty: VocabWord = { word: "", ipa: "", meaning: "" };
