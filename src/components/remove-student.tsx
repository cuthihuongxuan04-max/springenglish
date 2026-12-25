"use client";

import { useState, useTransition } from "react";
import { removeStudent } from "@/app/teacher/actions";

export default function RemoveStudent({
  classId,
  studentId,
  name,
}: {
  classId: string;
  studentId: string;
  name: string;
}) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    if (
      !window.confirm(
        `Xóa ${name} khỏi lớp?\n\nEm sẽ không vào được lớp này nữa và không còn trong danh sách điểm danh, học phí. Bài làm và điểm cũ vẫn được giữ, em vào lại lớp bằng mã thì thấy như cũ.`,
      )
    ) {
      return;
    }
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await removeStudent(classId, studentId);
        if (result.error) setError(result.error);
      } catch {
        setError("Có lỗi xảy ra, vui lòng thử lại.");
      }
    });
  }

  return (
    <span className="mt-2 block">
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Xóa ${name} khỏi lớp`}
        className="rounded-full border border-red-600/30 px-3 py-1 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
      >
        {pending ? "Đang xóa..." : "Xóa khỏi lớp"}
      </button>
      {error && (
        <span role="alert" className="mt-1 block text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}
