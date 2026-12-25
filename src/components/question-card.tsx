import type { Question } from "@/lib/speaking";

export default function QuestionCard({
  question,
  pictureUrl,
}: {
  question: Question;
  pictureUrl?: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      {question.text && (
        <p lang="en" className="whitespace-pre-line break-words">
          {question.text}
        </p>
      )}
      {question.image &&
        (pictureUrl ? (
          // Link tạm của kho riêng tư, không tối ưu trước được bằng next/image
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pictureUrl}
            alt="Tranh cần mô tả"
            className="max-h-96 w-full rounded-xl object-contain"
          />
        ) : (
          <p className="text-sm text-red-600">
            Không mở được tranh, hãy tải lại trang.
          </p>
        ))}
    </div>
  );
}
