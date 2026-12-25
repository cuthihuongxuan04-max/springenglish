import type { AiGrade, AiItem } from "@/lib/homework";

const verdicts: Record<AiItem["verdict"], { label: string; color: string }> = {
  right: { label: "Đúng", color: "text-accent-dark" },
  partial: { label: "Đúng một phần", color: "text-amber-700" },
  wrong: { label: "Sai", color: "text-red-600" },
  blank: { label: "Bỏ trống", color: "text-red-600" },
};

// AI chấm từng câu ra sao, để giáo viên kiểm tra trước khi lưu điểm
export default function AiGradeResult({ grade }: { grade: AiGrade }) {
  const right = grade.items.filter((item) => item.verdict === "right").length;
  return (
    <details className="rounded-xl bg-background px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium text-accent-dark">
        AI chấm thử: {grade.score.toLocaleString("vi-VN")}/10
        {grade.items.length > 0 && `, đúng ${right}/${grade.items.length} câu`}
      </summary>
      {grade.items.length === 0 ? (
        <p className="mt-2 text-sm">Bài viết tự do, AI chấm chung cả bài.</p>
      ) : (
        <ol className="mt-2 flex flex-col divide-y divide-accent-dark/10 text-sm">
          {grade.items.map((item, index) => (
            <li key={index} className="break-words py-2">
              <p>
                <b>{item.label}:</b> {item.student || "(bỏ trống)"}{" "}
                <span className={`font-medium ${verdicts[item.verdict].color}`}>
                  {verdicts[item.verdict].label}
                </span>
              </p>
              {item.verdict !== "right" && (
                <p className="text-accent-dark">Đáp án: {item.answer}</p>
              )}
              {item.note && <p>{item.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
