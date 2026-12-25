"use client";

import { useState } from "react";
import { gradeWithAi } from "@/app/teacher/homework/actions";

// Chấm lần lượt từng bài, một bài lỗi thì vẫn chấm tiếp các bài sau
export default function AiGradeButton({
  submissionIds,
  label,
}: {
  submissionIds: string[];
  label: string;
}) {
  // Đang chấm bài thứ mấy, 0 là không chấm
  const [current, setCurrent] = useState(0);
  const [total, setTotal] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);

  async function grade() {
    setErrors([]);
    setTotal(submissionIds.length);
    const failed: string[] = [];
    // Danh sách trên trang ngắn dần khi từng bài chấm xong, nên giữ danh sách lúc bấm
    for (const [index, id] of submissionIds.entries()) {
      setCurrent(index + 1);
      try {
        const { error } = await gradeWithAi(id);
        if (error) failed.push(error);
      } catch {
        failed.push("AI chưa chấm được, vui lòng thử lại.");
      }
    }
    setCurrent(0);
    setErrors([...new Set(failed)]);
  }

  if (submissionIds.length === 0 && current === 0 && errors.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={grade}
        disabled={current > 0 || submissionIds.length === 0}
        className="rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark disabled:opacity-60"
      >
        {current > 0
          ? `AI đang chấm${total > 1 ? ` ${current}/${total}` : ""}...`
          : label}
      </button>
      <div aria-live="polite" className="text-sm text-red-600 empty:hidden">
        {errors.map((error) => (
          <p key={error}>{error}</p>
        ))}
      </div>
    </div>
  );
}
