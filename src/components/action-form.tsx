"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/components/single-field-form";
import type { StoredFile } from "@/lib/homework";
import { removeFiles, uploadFiles, UploadError } from "@/lib/upload-homework";

// Form gửi tới Server Action. Khác với <form action>, nội dung đã gõ được giữ lại nếu có lỗi.
// Có `upload` thì file được tải thẳng lên kho Supabase trước (Vercel giới hạn dung lượng gửi),
// vào thư mục <classId trong form>/<upload.folder>.
export default function ActionForm({
  action,
  buttonLabel,
  upload,
  replaces = [],
  resetOnSuccess = false,
  confirmMessage,
  quiet = false,
  children,
}: {
  action: (formData: FormData) => Promise<FormState>;
  buttonLabel: string;
  upload?: { label: string; folder: string; audio?: boolean };
  replaces?: StoredFile[];
  resetOnSuccess?: boolean;
  confirmMessage?: string;
  quiet?: boolean;
  children: ReactNode;
}) {
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const isChosen = (item: FormDataEntryValue): item is File =>
      item instanceof File && item.size > 0;
    // Mỗi bài nghe có một ô audio. Gửi kèm audio của từng bài là file thứ mấy, -1 là chưa có.
    const audio = formData.getAll("audio");
    const tracks = audio.filter(isChosen);
    const chosen = [...tracks, ...formData.getAll("upload").filter(isChosen)];
    formData.delete("upload");
    formData.delete("audio");
    if (audio.length > 0) {
      formData.set(
        "audioFiles",
        JSON.stringify(
          audio.map((item) => (isChosen(item) ? tracks.indexOf(item) : -1)),
        ),
      );
    }
    setState({});

    startTransition(async () => {
      let uploaded: StoredFile[] = [];
      try {
        if (upload && chosen.length > 0) {
          uploaded = await uploadFiles(
            chosen,
            `${formData.get("classId")}/${upload.folder}`,
          );
          formData.set("files", JSON.stringify(uploaded));
        }
        const result = await action(formData);
        setState(result);
        if (result.error) {
          await removeFiles(uploaded);
        } else {
          if (uploaded.length > 0) {
            await removeFiles(replaces);
            // Bấm lưu lần nữa thì không tải lại file vừa gửi
            for (const input of form.querySelectorAll<HTMLInputElement>(
              "input[type=file]",
            )) {
              input.value = "";
            }
          }
          if (resetOnSuccess) form.reset();
        }
      } catch (error) {
        // Không xóa file ở đây: mất mạng giữa chừng thì bài có thể đã được lưu
        setState({
          error:
            error instanceof UploadError
              ? error.message
              : "Có lỗi xảy ra, vui lòng thử lại.",
        });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {children}
      {upload && (
        <label className="flex flex-col gap-1 text-sm font-medium text-foreground/80">
          {upload.label}
          <input
            type="file"
            name="upload"
            multiple
            accept={`.doc,.docx,.pdf,image/*${upload.audio ? ",.mp3,.m4a,.aac,.wav" : ""}`}
            className="min-w-0 rounded-xl border border-accent-dark/20 px-4 py-2 font-normal"
          />
        </label>
      )}
      <button
        type="submit"
        disabled={pending}
        className={`rounded-full px-5 py-3 text-sm font-medium disabled:opacity-60 sm:self-start ${
          quiet
            ? "border border-accent-dark/30 text-accent-dark"
            : "bg-accent-dark text-white"
        }`}
      >
        {pending ? "Đang xử lý..." : buttonLabel}
      </button>
      <p aria-live="polite" className="text-sm empty:-mt-4">
        {state.error && <span className="text-red-600">{state.error}</span>}
        {state.success && (
          <span className="text-accent-dark">{state.success}</span>
        )}
      </p>
    </form>
  );
}
