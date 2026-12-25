"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ClipboardEvent } from "react";
import {
  deleteUnitExercise,
  saveUnitExercise,
} from "@/app/teacher/units/actions";
import Field, { inputClass } from "@/components/field";
import MarkedText from "@/components/marked-text";
import { toInputTime } from "@/lib/dates";
import { underlinedPaste } from "@/lib/paste-underline";
import { Sound } from "@/components/sound-choice";
import {
  kinds,
  optionLetter,
  missingMeanings,
  missingTranslations,
  parseExercise,
  type Kind,
} from "@/lib/units";

const choiceSample = (question: string, options: string) => ({
  text: `1. ${question}\n${options}`,
  key: "1B 2C 3A",
});

const samples: Record<Kind, { text: string; key: string }> = {
  stress: {
    text: "1. A. village   B. begin   C. artist   D. famous\n2. A. ...",
    key: "1B 2C 3A",
  },
  sound: {
    text: "1. A. work[ed]   B. play[ed]   C. stopp[ed]   D. watch[ed]\n2. A. ...",
    key: "1B /t/ /d/ /t/ /t/\n2C ...",
  },
  match: {
    text: "artisan = nghệ nhân\ncommunity = cộng đồng\nhandicraft = đồ thủ công",
    key: "",
  },
  collocation: {
    text: "take + notes = ghi chép\nkeep + a promise = giữ lời hứa\ndye + your hair = nhuộm tóc",
    key: "",
  },
  preposition: {
    text: "1. She is interested ___ music.\n2. We are proud ___ our village.",
    key: "1. in\n2. of",
  },
  vocab_mcq: choiceSample(
    "The village is famous for its ___.",
    "A. handicrafts\nB. ...\nC. ...\nD. ...",
  ),
  synonym: choiceSample(
    "The town is very [peaceful]. (CLOSEST)",
    "A. noisy\nB. quiet\nC. ...\nD. ...",
  ),
  grammar_mcq: choiceSample(
    "She ___ to school every day.",
    "A. go\nB. goes\nC. going\nD. gone",
  ),
  written: {
    text: "1. She (live) ___ here since 2010.\n2. I last saw him two years ago.\nI haven't ___",
    key: "1. has lived\n2. seen him for two years / seen him in two years",
  },
  fix: {
    text: "1. She go to school every day.\n2. He is interested on music.",
    key: "1. go -> goes\n2. on -> in",
  },
};

// Giáo viên dán đề và đáp án, web tách thành từng câu và cho xem trước
export default function UnitEditor({
  id,
  classId,
  unit,
  topicId,
  kind,
  title: savedTitle,
  text: savedText,
  answerKey: savedKey,
  explain: savedExplain,
  dueAt,
}: {
  id: string | null;
  classId: string;
  unit: number | null;
  topicId: string | null;
  kind: Kind;
  title: string;
  text: string;
  answerKey: string;
  explain: string;
  dueAt: string | null;
}) {
  const router = useRouter();
  const { format, part } = kinds[kind];
  const [title, setTitle] = useState(savedTitle);
  const [text, setText] = useState(savedText);
  const [key, setKey] = useState(savedKey);
  const [explain, setExplain] = useState(savedExplain);
  const [due, setDue] = useState(dueAt ? toInputTime(dueAt) : "");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const parsed = parseExercise(kind, text, key, explain);
  // Trọng âm, phát âm và nối từ chỉ có từ rời, không có câu để dịch
  const hasSentences = !["stress", "sound", "match", "collocation"].includes(
    kind,
  );
  const isVocabChoice = kind === "vocab_mcq" || kind === "synonym";
  const unexplained = missingMeanings(kind, parsed.questions, parsed.key);
  const untranslated = missingTranslations(kind, parsed.questions, parsed.key);
  const listPath = `/teacher/units?${new URLSearchParams({
    class: classId,
    ...(unit ? { unit: String(unit), part } : { topic: topicId! }),
  })}`;

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (format !== "choice") return;
    const marked = underlinedPaste(event.clipboardData.getData("text/html"));
    if (!marked) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    setText(text.slice(0, selectionStart) + marked + text.slice(selectionEnd));
  }

  function run(action: () => ReturnType<typeof saveUnitExercise>) {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.error) setError(result.error);
        else router.push(listPath);
      } catch {
        setError("Có lỗi xảy ra, vui lòng thử lại.");
      }
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(() =>
          saveUnitExercise({
            id,
            classId,
            unit: unit ? String(unit) : null,
            topicId,
            kind,
            title,
            text,
            key,
            explain,
            due,
          }),
        );
      }}
      className="flex flex-col gap-4"
    >
      <Field label="Tên bài">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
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
          required
          className={inputClass}
        />
      </Field>
      <Field
        label={
          format === "match"
            ? "Mỗi dòng một từ: từ = nghĩa (web tự đảo thứ tự nghĩa)"
            : format === "collocation"
              ? "Mỗi dòng một cụm: động từ + danh từ = nghĩa (web tự đảo thứ tự)"
              : "Đề bài"
        }
      >
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onPaste={paste}
          rows={12}
          placeholder={samples[kind].text}
          className={inputClass}
        />
      </Field>
      {(kind === "sound" || kind === "synonym") && (
        <p className="-mt-2 text-sm text-foreground/70">
          Phần gạch chân nằm trong ngoặc vuông, ví dụ work[ed]. Dán từ Word thì
          web tự thêm ngoặc.
        </p>
      )}
      {format !== "match" && format !== "collocation" && (
        <Field label="Đáp án">
          <textarea
            value={key}
            onChange={(event) => setKey(event.target.value)}
            rows={format === "choice" ? 3 : 6}
            placeholder={samples[kind].key}
            className={inputClass}
          />
        </Field>
      )}
      {kind === "sound" && (
        <p className="-mt-2 text-sm text-foreground/70">
          Muốn web chữa cả phần IPA thì ghi thêm âm của A, B, C, D sau đáp án,
          ví dụ <span className="font-ipa">1B /t/ /d/ /t/ /t/</span>. Chỉ ghi 1B
          cũng được.
        </p>
      )}
      {(format === "fill" || format === "write") && (
        <p className="-mt-2 text-sm text-foreground/70">
          Câu có nhiều đáp án đúng thì ngăn bằng dấu /, ví dụ{" "}
          {format === "write" ? "has lived / has been living" : "in / at"}.
        </p>
      )}

      <Field label="Giải thích cho từng câu, không bắt buộc (học sinh nộp bài xong mới thấy)">
        <textarea
          value={explain}
          onChange={(event) => setExplain(event.target.value)}
          rows={6}
          placeholder={
            isVocabChoice
              ? "1. artisan: thợ thủ công\nDịch: Các nghệ nhân ở làng này rất khéo tay.\nNghĩa: cơ sở vật chất / nghệ nhân / hương thơm / vùng ngoại ô\n2. ..."
              : hasSentences
                ? "1. be famous for: nổi tiếng về\nDịch: Ngôi làng nổi tiếng về lụa.\n2. ..."
                : "1. Vì sao chọn đáp án này\n2. ..."
          }
          className={inputClass}
        />
      </Field>

      {hasSentences && (
        <p className="-mt-2 text-sm text-foreground/70">
          Dòng bắt đầu bằng chữ Dịch: là nghĩa của cả câu.
          {untranslated.length > 0 &&
            ` Chưa có bản dịch: câu ${untranslated.join(", ")}.`}
          {isVocabChoice &&
            " Dòng bắt đầu bằng chữ Nghĩa: là nghĩa của các đáp án theo thứ tự A, B, C, D, ngăn nhau bằng dấu / có khoảng trắng hai bên."}
          {unexplained.length > 0 &&
            ` Chưa đủ nghĩa các đáp án: câu ${unexplained.join(", ")}.`}
        </p>
      )}

      {text.trim() && (
        <p
          aria-live="polite"
          className={`text-sm ${parsed.error ? "text-red-600" : "text-accent-dark"}`}
        >
          {parsed.error ??
            `Đã nhận đủ ${parsed.questions.length} câu và đáp án.`}
        </p>
      )}
      {parsed.questions.length > 0 && (
        <details className="rounded-2xl border border-accent-dark/20 px-4 py-3">
          <summary className="cursor-pointer font-medium">Xem trước</summary>
          {parsed.intro && (
            <p className="mt-3 whitespace-pre-line break-words">
              {parsed.intro}
            </p>
          )}
          <ol className="mt-3 flex flex-col gap-3 text-sm">
            {parsed.questions.map((question, index) => (
              <li key={index} className="break-words">
                <span className="whitespace-pre-line">
                  <span className="font-bold">{question.label}.</span>{" "}
                  <MarkedText text={question.text} />
                </span>
                {question.options.map((option, place) => (
                  <span key={place} className="block pl-4">
                    {optionLetter(place)}. <MarkedText text={option} />{" "}
                    {parsed.key[index].ipa?.[place] && (
                      <Sound symbol={parsed.key[index].ipa[place]} />
                    )}
                  </span>
                ))}
                <span className="block text-accent-dark">
                  Đáp án: {parsed.key[index].accepted.join(" / ") || "chưa có"}
                </span>
                {parsed.key[index].explain && (
                  <span className="block whitespace-pre-line text-foreground/70">
                    Giải thích: {parsed.key[index].explain}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending || !!parsed.error}
          className="rounded-full bg-accent-dark px-6 py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Đang xử lý..." : "Lưu bài"}
        </button>
        <button
          type="button"
          onClick={() => router.push(listPath)}
          className="text-sm font-medium text-accent-dark"
        >
          Về danh sách bài
        </button>
        {id && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (
                window.confirm(
                  "Xóa bài này cùng kết quả của học sinh? Không khôi phục lại được.",
                )
              ) {
                run(() => deleteUnitExercise(id));
              }
            }}
            className="ml-auto text-sm font-medium text-red-600 disabled:opacity-60"
          >
            Xóa bài
          </button>
        )}
      </div>
    </form>
  );
}
