"use client";

import {
  useContext,
  useRef,
  useState,
  useTransition,
  type ClipboardEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import Field, { inputClass } from "@/components/field";
import { ImageButton, ImagesContext, imageKey } from "@/components/word-images";
import { hideWord } from "@/lib/hide-word";
import { readSheet, readTable } from "@/lib/read-sheet";
import {
  completeWords,
  fillWord,
  MAX_EXAMPLE,
  MAX_WORDS,
  parseVocab,
  parseVocabTable,
  type VocabSet,
  type VocabWord,
} from "@/lib/vocab";

// file, url: ảnh vừa chọn, bấm lưu mới gửi đi
export type WordRow = VocabWord & { key: number; file?: File; url?: string };

export type SaveResult = { error?: string; success?: string };

// Bảng nhập từ dùng chung cho giáo viên và học sinh: mỗi dòng một thẻ, bỏ trống nghĩa thì web tra giúp.
// Phải nằm trong WordImages để chọn được ảnh.
export default function WordSetForm({
  set,
  sharedImages = false,
  saveLabel,
  saveImage,
  removeImage,
  save,
  children,
}: {
  set?: VocabSet;
  // true: ảnh đi theo bộ từ cho cả lớp. false: ảnh của riêng học sinh, đi theo từ.
  sharedImages?: boolean;
  saveLabel: string;
  // Trả về đường dẫn nếu ảnh đi theo bộ từ
  saveImage: (word: string, file: File) => Promise<string | void>;
  removeImage?: (word: string) => Promise<void>;
  save: (title: string, words: VocabWord[]) => Promise<SaveResult>;
  // Ô nhập thêm, đặt dưới tên bộ từ
  children?: ReactNode;
}) {
  const images = useContext(ImagesContext)!;
  const nextKey = useRef(1000);
  const [title, setTitle] = useState(set?.title ?? "");
  const [rows, setRows] = useState<WordRow[]>(() =>
    (set?.words ?? blankWords()).map((word, key) => ({ ...word, key })),
  );
  const [problems, setProblems] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [reading, setReading] = useState(false);
  const [pending, startTransition] = useTransition();

  const change = (key: number, next: Partial<WordRow>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...next } : row)),
    );
  const withKeys = (words: VocabWord[]): WordRow[] =>
    words.map((word) => ({ ...word, key: nextKey.current++ }));

  // Điền sẵn nghĩa cho các dòng còn trống, sửa lại được
  async function suggest(added: WordRow[]) {
    const filled = new Map(
      (
        await Promise.all(
          added
            .filter(({ word, meaning }) => word.trim() && !meaning.trim())
            .map((row) => fillWord({ ...row, meaning: "" })),
        )
      ).map((row) => [row.key, row]),
    );
    setRows((current) =>
      current.map((row) => {
        const found = filled.get(row.key);
        return found?.meaning && found.word === row.word && !row.meaning.trim()
          ? { ...row, ipa: found.ipa, meaning: found.meaning }
          : row;
      }),
    );
  }

  // Dán cả danh sách vào một ô thì tách ra thành nhiều thẻ
  function handlePaste(event: ClipboardEvent, key: number) {
    const text = event.clipboardData.getData("text/plain").trim();
    if (!/[\n\t]/.test(text)) return;
    event.preventDefault();
    const added = withKeys(
      // Chép từ Excel, Google Sheets thì các ô cách nhau bằng tab
      text.split("\n", 1)[0].includes("\t")
        ? parseVocabTable(readTable(text))
        : parseVocab(text),
    );
    setRows((current) =>
      current.flatMap((row) =>
        row.key !== key
          ? [row]
          : row.word || row.meaning
            ? [row, ...added]
            : added,
      ),
    );
    suggest(added);
  }

  async function importFile(file: File) {
    setProblems([]);
    setMessage("");
    setReading(true);
    try {
      const read = parseVocabTable(await readSheet(file));
      if (read.length === 0) {
        setProblems([
          "Không thấy từ nào trong file. Điền từ vào cột Từ tiếng Anh nhé.",
        ]);
        return;
      }
      const kept = rows.filter(
        ({ word, meaning, example }) => word || meaning || example,
      );
      const seen = new Set(kept.map(({ word }) => imageKey(word)));
      const fresh = read.filter(({ word }) => {
        const key = imageKey(word);
        if (key && seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const added = withKeys(
        fresh.slice(0, Math.max(0, MAX_WORDS - kept.length)),
      );
      setRows([...kept, ...added]);
      await suggest(added);
      setMessage(
        [
          `Đã điền ${added.length} từ trong file. Xem lại rồi bấm ${saveLabel} nhé.`,
          read.length > fresh.length &&
            `Bỏ qua ${read.length - fresh.length} từ bị trùng.`,
          fresh.length > added.length &&
            `Một bộ có tối đa ${MAX_WORDS} từ nên còn ${fresh.length - added.length} từ chưa vào.`,
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch {
      setProblems([
        "Không đọc được file này. Hãy lưu file dạng .xlsx rồi thử lại.",
      ]);
    } finally {
      setReading(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setProblems([]);
    setMessage("");
    startTransition(async () => {
      try {
        const filled = rows
          .map(({ word, ipa, meaning, example, image }) => ({
            word: tidy(word),
            ipa,
            meaning: meaning.normalize("NFC").trim(),
            ...(example?.trim() && {
              example: example.normalize("NFC").trim(),
            }),
            ...(image && { image }),
          }))
          .filter(({ word, meaning, example }) => word || meaning || example);
        const { words, problems } = await completeWords(
          filled.filter(({ word }) => word),
        );
        for (const { word, meaning, example } of filled) {
          if (!word)
            problems.push(
              `Dòng "${(meaning || example || "").slice(0, 30)}" chưa có từ`,
            );
        }
        if (filled.length === 0) problems.push("Thêm ít nhất một từ nhé");
        if (problems.length > 0) return setProblems(problems);

        // Gửi ảnh trước, ảnh nào hỏng thì vẫn còn ở đây để chọn lại
        const paths = new Map<string, string>();
        const failed = await Promise.all(
          rows.map(async ({ key, word, file }) => {
            if (!word.trim() || !file) return [];
            try {
              const path = await saveImage(tidy(word), file);
              if (path) {
                paths.set(imageKey(tidy(word)), path);
                change(key, { file: undefined, image: path });
              } else change(key, { file: undefined, url: undefined });
              return [];
            } catch {
              return [`Chưa lưu được ảnh của "${word}", thử lại nhé`];
            }
          }),
        );
        if (failed.flat().length > 0) return setProblems(failed.flat());

        const result = await save(
          title,
          words.map((item) => {
            const path = paths.get(imageKey(item.word));
            return path ? { ...item, image: path } : item;
          }),
        );
        if (result.error) return setProblems([result.error]);
        if (!result.success) return;
        setMessage(result.success);
        if (!set) {
          setTitle("");
          setRows(withKeys(blankWords()));
        }
      } catch {
        setProblems(["Có lỗi xảy ra, thử lại nhé"]);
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
      {children}
      <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
        <a
          href="/mau-bo-tu.xlsx"
          download="Mau bo tu.xlsx"
          className="rounded-full border border-accent-dark/30 px-5 py-3 text-accent-dark hover:bg-accent-dark/5"
        >
          Tải file mẫu
        </a>
        <label className="cursor-pointer rounded-full border border-accent-dark/30 px-5 py-3 text-accent-dark hover:bg-accent-dark/5 has-focus-visible:outline-2">
          {reading ? "Đang đọc file..." : "Nhập từ file"}
          <input
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            disabled={reading || pending}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) importFile(file);
            }}
          />
        </label>
      </div>
      <p className="text-sm text-foreground/70">
        Để trống nghĩa thì web tra giúp. Dán cả danh sách vào ô từ cũng được.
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
              onBlur={() => suggest([row])}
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
              url={
                row.url ??
                images.urls[
                  sharedImages ? (row.image ?? "") : imageKey(row.word)
                ]
              }
              onChange={async (file) => {
                if (file) {
                  change(row.key, { file, url: URL.createObjectURL(file) });
                  return;
                }
                if (!row.file) await removeImage?.(row.word);
                change(row.key, {
                  file: undefined,
                  url: undefined,
                  image: undefined,
                });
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
              className="size-11 rounded-full text-xl text-foreground/60 hover:bg-card hover:text-red-600 max-sm:col-start-2 max-sm:row-start-1"
            >
              ×
            </button>
            <div className="max-sm:col-span-2 sm:col-span-4">
              <input
                value={row.example ?? ""}
                onChange={(event) =>
                  change(row.key, { example: event.target.value })
                }
                maxLength={MAX_EXAMPLE}
                lang="en"
                autoComplete="off"
                aria-label={`Ví dụ ${index + 1}`}
                placeholder="Ví dụ, thẻ sẽ tự đục từ này"
                className={`${inputClass} w-full`}
              />
              {missesWord(row) && (
                <p className="mt-1 text-sm text-foreground/70">
                  Câu này chưa có từ &quot;{row.word.trim()}&quot; nên thẻ không
                  đục được.
                </p>
              )}
            </div>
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
      <p aria-live="polite" className="text-sm text-accent-dark empty:-mt-5">
        {message}
      </p>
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
          disabled={pending || reading}
          className="rounded-full bg-accent-dark px-7 py-3 text-white disabled:opacity-60"
        >
          {pending ? "Đang lưu..." : saveLabel}
        </button>
      </div>
    </form>
  );
}

const empty: VocabWord = { word: "", ipa: "", meaning: "" };
const blankWords = () => Array.from({ length: 4 }, () => empty);
const missesWord = ({ word, example }: VocabWord) =>
  Boolean(word.trim() && example?.trim()) &&
  // Tự gõ sẵn chỗ trống thì thôi
  !example!.includes("__") &&
  hideWord(example!, word) === example;
const tidy = (word: string) =>
  word.normalize("NFC").replace(/\s+/g, " ").trim();
