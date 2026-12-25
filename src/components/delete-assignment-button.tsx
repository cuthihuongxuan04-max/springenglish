"use client";

import { useState, useTransition } from "react";
import { deleteAssignment } from "@/app/teacher/homework/actions";
import type { StoredFile } from "@/lib/homework";
import { removeFiles } from "@/lib/upload-homework";
import { useRouter } from "next/navigation";

export default function DeleteAssignmentButton({
  assignmentId,
  classId,
  files,
}: {
  assignmentId: string;
  classId: string;
  files: StoredFile[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function handleClick() {
    if (!window.confirm("Xóa bài tập này? Không khôi phục lại được.")) return;
    startTransition(async () => {
      const result = await deleteAssignment(assignmentId);
      if (result.error) {
        setError(result.error);
        return;
      }
      await removeFiles(files);
      router.push(`/teacher/homework?class=${classId}`);
    });
  }

  return (
    <div className="text-sm">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className="font-medium text-red-600 disabled:opacity-60"
      >
        {pending ? "Đang xóa..." : "Xóa bài tập"}
      </button>
      {error && <p className="mt-1 text-red-600">{error}</p>}
    </div>
  );
}
