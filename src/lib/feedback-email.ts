import { formatDateTime } from "@/lib/homework";
import { shortName } from "@/lib/progress";
import { NEEDS_REDO, ratingLabels } from "@/lib/speaking";

export type AnswerFeedback = {
  // Ví dụ "Question 2" hoặc "Câu 2"
  label: string;
  text: string;
  comment: string;
  rating: string | null;
};

// Thư báo cho một học sinh khi giáo viên vừa nhận xét bài luyện nói
export function feedbackEmail({
  fullName,
  className,
  title,
  answers,
  redoDue,
  url,
}: {
  fullName: string | null | undefined;
  className: string;
  title: string;
  answers: AnswerFeedback[];
  redoDue: string | null;
  url: string | null;
}) {
  const redo = answers.filter(({ rating }) => rating === NEEDS_REDO);
  return {
    subject:
      redo.length > 0
        ? `Em cần quay lại bài Luyện nói: ${title}`
        : `Nhận xét bài Luyện nói: ${title}`,
    text: [
      `Chào ${shortName(fullName)},`,
      "",
      `Giáo viên vừa nhận xét bài Luyện nói "${title}" của em ở lớp ${className}.`,
      ...answers.flatMap(({ label, text, comment, rating }) => [
        "",
        // Đề Part 2 có nhiều dòng, chỉ cần dòng đầu
        `${label}. ${text.trim().split("\n")[0]}`,
        ...(comment ? [`Nhận xét: ${comment}`] : []),
        ...(rating ? [`Điểm: ${ratingLabels[rating]}`] : []),
      ]),
      "",
      ...(redo.length > 0
        ? [
            `Em cần quay lại: ${redo.map(({ label }) => label).join(", ")}.`,
            ...(redoDue ? [`Hạn quay lại: ${formatDateTime(redoDue)}`] : []),
            "Em đọc nhận xét, luyện lại rồi quay video mới nhé.",
          ]
        : []),
      ...(url ? [`Mở bài tại: ${url}`] : []),
      "",
      "Spring English",
    ].join("\n"),
  };
}
