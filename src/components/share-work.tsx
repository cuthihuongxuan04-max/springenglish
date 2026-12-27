"use client";

import { useEffect, useState } from "react";
import { shareWork } from "@/app/teacher/share-actions";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import { createClient } from "@/lib/supabase/client";

type ClassRow = { id: string; name: string; grade: number | null };

// Chọn lớp và hạn để giao lại bài này. Danh sách lớp chỉ tải khi giáo viên bấm mở.
export default function ShareWork({
  kind,
  id,
  classId,
}: {
  kind: "homework" | "lesson";
  id: string;
  classId: string;
}) {
  const [classes, setClasses] = useState<ClassRow[] | null>();

  useEffect(() => {
    let left = false;
    createClient()
      .from("classes")
      .select("id, name, grade")
      .order("created_at", { ascending: false })
      .overrideTypes<ClassRow[], { merge: false }>()
      .then(({ data }) => {
        if (left) return;
        // Lớp THCS chỉ học theo Unit
        setClasses(
          data && data.filter((item) => item.id !== classId && !item.grade),
        );
      });
    return () => {
      left = true;
    };
  }, [classId]);

  if (!classes || classes.length === 0) {
    return (
      <p className="text-foreground/70">
        {classes === undefined
          ? "Đang tải danh sách lớp..."
          : classes === null
            ? "Không tải được danh sách lớp, vui lòng tải lại trang."
            : "Bạn chưa có lớp nào khác để giao bài này."}
      </p>
    );
  }
  return (
    <ActionForm action={shareWork} buttonLabel="Giao bài" resetOnSuccess>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="workId" value={id} />
      <Field label="Giao cho lớp">
        <select name="classId" required defaultValue="" className={inputClass}>
          <option value="" disabled>
            Chọn lớp
          </option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Hạn nộp">
        <input
          type="datetime-local"
          name="dueAt"
          required
          className={inputClass}
        />
      </Field>
    </ActionForm>
  );
}
