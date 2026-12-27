"use client";

import { useState, useTransition } from "react";
import { removeStudent } from "@/app/teacher/actions";

// Nút xóa nằm sau dấu ⋯ để không bấm nhầm
export default function RemoveStudent({
  classId,
  studentId,
  name,
}: {
  classId: string;
  studentId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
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
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
      {open && (
        <button
          type="button"
          onClick={remove}
          disabled={pending}
          aria-label={`Xóa ${name} khỏi lớp`}
          className="rounded-full border border-red-600/30 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
        >
          {pending ? "Đang xóa..." : "Xóa khỏi lớp"}
        </button>
      )}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`Thêm lựa chọn cho ${name}`}
        className="flex size-10 items-center justify-center rounded-full text-xl font-bold text-accent-dark hover:bg-accent/40"
      >
        ⋯
      </button>
      {error && (
        <span role="alert" className="w-full text-right text-sm text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
