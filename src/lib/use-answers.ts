import { useEffect, useState } from "react";

// Câu trả lời của học sinh. Bài đang làm dở được giữ trên máy của em, lỡ tắt trang thì mở
// lại vẫn còn.
export function useAnswers(
  count: number,
  submitted: string[] | null | undefined,
  draftKey: string,
) {
  const [answers, setAnswers] = useState<string[]>(
    () => submitted ?? Array.from({ length: count }, () => ""),
  );

  useEffect(() => {
    if (submitted) return;
    try {
      const draft: unknown = JSON.parse(localStorage.getItem(draftKey) ?? "");
      if (
        Array.isArray(draft) &&
        draft.length === count &&
        draft.every((answer) => typeof answer === "string")
      ) {
        // Máy chủ không đọc được bài nháp nên phải điền sau khi trang đã mở
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setAnswers(draft);
      }
    } catch {
      // Chưa có bài nháp, hoặc trình duyệt không cho lưu
    }
  }, [draftKey, count, submitted]);

  function change(index: number, value: string) {
    const next = answers.map((answer, i) => (i === index ? value : answer));
    setAnswers(next);
    try {
      localStorage.setItem(draftKey, JSON.stringify(next));
    } catch {
      // Không lưu được bài nháp thì em vẫn làm và nộp bình thường
    }
  }

  return { answers, change };
}
