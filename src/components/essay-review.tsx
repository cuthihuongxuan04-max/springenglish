import {
  countKinds,
  essayText,
  isPraise,
  markKinds,
  sortMarks,
  splitEssay,
  type EssayMark,
  type EssayVersion,
} from "@/lib/essay";

// Số thứ tự lỗi được vẽ bằng CSS để không lẫn vào chữ của bài khi bôi đen
export const markClass = (mark: EssayMark) =>
  `rounded px-0.5 after:ml-0.5 after:align-super after:text-xs after:font-bold after:content-[attr(data-n)] ${
    isPraise(mark)
      ? "bg-accent/60 after:text-accent-dark"
      : "bg-red-100 after:text-red-600"
  }`;

// Bài viết kèm các chỗ giáo viên đã chữa
export default function EssayReview({
  content,
  marks: saved,
}: {
  content: string;
  marks: EssayMark[];
}) {
  const marks = sortMarks(saved);
  const counts = countKinds(marks);
  return (
    <div className="flex flex-col gap-3">
      <p
        lang="en"
        className="whitespace-pre-wrap break-words rounded-xl bg-background px-4 py-3 leading-8"
      >
        {splitEssay(essayText(content), marks).map(({ text, mark }, index) =>
          mark === undefined ? (
            text
          ) : (
            <span
              key={index}
              data-n={mark + 1}
              className={markClass(marks[mark])}
            >
              {text}
            </span>
          ),
        )}
      </p>
      {counts && <p className="text-sm font-medium text-red-600">{counts}</p>}
      {marks.length > 0 && (
        <ol className="flex flex-col gap-1 text-sm">
          {marks.map((mark, index) => (
            <li key={index} className="break-words">
              <b
                className={isPraise(mark) ? "text-accent-dark" : "text-red-600"}
              >
                {index + 1}. {markKinds[mark.kind] ?? "Lỗi"}
              </b>
              {mark.note && `: ${mark.note}`}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Các bản trước khi em sửa, bản mới nhất ở trên
export function EssayVersions({ versions }: { versions: EssayVersion[] }) {
  return versions
    .toSorted((a, b) => b.number - a.number)
    .map(({ number, content, marks, score, feedback }) => (
      <details key={number}>
        <summary className="cursor-pointer text-sm font-medium text-accent-dark">
          Bản {number}
          {score !== null && `, điểm ${score.toLocaleString("vi-VN")}/10`}
        </summary>
        <div className="mt-2">
          <EssayReview content={content} marks={marks} />
          {feedback && (
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">
              Nhận xét: {feedback}
            </p>
          )}
        </div>
      </details>
    ));
}
