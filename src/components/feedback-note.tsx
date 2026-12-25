import DueDate from "@/components/due-date";
import { ratingLabels, type Feedback } from "@/lib/speaking";

// Nhận xét của giáo viên cho một câu, hiện ngay dưới câu đó
export default function FeedbackNote({
  title = "Nhận xét của giáo viên",
  feedback,
}: {
  title?: string;
  feedback: Feedback;
}) {
  return (
    <div className="text-sm text-red-600">
      <p className="font-medium">{title}</p>
      {feedback.comment && (
        <p className="whitespace-pre-line break-words">{feedback.comment}</p>
      )}
      {feedback.rating && (
        <p>
          Điểm: <b lang="en">{ratingLabels[feedback.rating]}</b>
        </p>
      )}
    </div>
  );
}

// Dòng nhắc bên học sinh: cần quay lại, hoặc đã quay lại và đang chờ
export function RedoNote({ feedback }: { feedback: Feedback }) {
  if (feedback.redo) {
    return (
      <div>
        <p className="text-sm font-bold text-red-600">
          Em cần quay lại câu này.
        </p>
        {feedback.redoDue && (
          <DueDate label="Hạn quay lại" dueAt={feedback.redoDue} />
        )}
      </div>
    );
  }
  return feedback.retaken ? (
    <p className="text-sm text-foreground/70">
      Em đã quay lại, chờ giáo viên xem lại.
    </p>
  ) : null;
}
