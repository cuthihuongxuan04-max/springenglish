"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteAssignment } from "@/app/teacher/homework/actions";
import { deleteLesson } from "@/app/teacher/lessons/actions";
import { deleteUnitExercise } from "@/app/teacher/units/actions";
import ShareWork from "@/components/share-work";

const remove = {
  homework: deleteAssignment,
  lesson: deleteLesson,
  unit: (id: string) => deleteUnitExercise(id),
};

// Nút Sửa, Giao cho lớp khác và Xóa của một bài. Ở danh sách bài thì nằm sau dấu ⋯. done là số em đã làm bài, để giáo viên biết sẽ mất những gì.
export default function WorkTools({
  kind,
  id,
  title,
  done,
  classId,
  editHref,
  listHref,
}: {
  kind: keyof typeof remove;
  id: string;
  title: string;
  done: number;
  // Lớp của bài này. Có thì giao lại được cho lớp khác.
  classId?: string;
  // Có ở danh sách bài
  editHref?: string;
  // Có ở trang của bài: xóa xong thì về danh sách
  listHref?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [sharing, setSharing] = useState(false);
  const isInList = Boolean(editHref);
  const [isOpen, setIsOpen] = useState(!isInList);

  function handleDelete() {
    const lost =
      done > 0
        ? `Đã có ${done} em làm bài này. Xóa là mất luôn bài làm, điểm và nhận xét của các em.\n\n`
        : "";
    if (
      !window.confirm(`${lost}Xóa bài "${title}"? Không khôi phục lại được.`)
    ) {
      return;
    }
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await remove[kind](id, done > 0);
        if (result.error) setError(result.error);
        else if (listHref) router.push(listHref);
      } catch {
        setError("Có lỗi xảy ra, vui lòng thử lại.");
      }
    });
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-2 text-sm ${isInList ? "justify-end" : ""}`}
    >
      {isOpen && (
        <>
          {editHref && (
            <Link
              href={editHref}
              aria-label={`Sửa bài ${title}`}
              className="rounded-full border border-accent-dark/30 px-4 py-2 font-medium text-accent-dark hover:bg-accent-dark/5"
            >
              Sửa
            </Link>
          )}
          {classId && (
            <button
              type="button"
              aria-expanded={sharing}
              onClick={() => setSharing(!sharing)}
              className="rounded-full border border-accent-dark/30 px-4 py-2 font-medium text-accent-dark hover:bg-accent-dark/5"
            >
              Giao cho lớp khác
            </button>
          )}
          <button
            type="button"
            onClick={handleDelete}
            disabled={pending}
            aria-label={`Xóa bài ${title}`}
            className="rounded-full border border-red-600/30 px-4 py-2 font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            {pending ? "Đang xóa..." : editHref ? "Xóa" : "Xóa bài"}
          </button>
        </>
      )}
      {isInList && (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={`Thêm lựa chọn cho bài ${title}`}
          onClick={() => {
            setIsOpen(!isOpen);
            setSharing(false);
          }}
          className="flex size-10 items-center justify-center rounded-full text-xl font-bold text-accent-dark hover:bg-accent/40"
        >
          ⋯
        </button>
      )}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {sharing && classId && kind !== "unit" && (
        <div className="w-full rounded-xl bg-background px-4 py-3">
          <ShareWork kind={kind} id={id} classId={classId} />
        </div>
      )}
    </div>
  );
}
