"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { inputClass } from "@/components/field";

type Picture = { id: number; alt: string; url: string };

// Bảng ảnh gợi ý cho một từ. Em chọn một ảnh, tìm bằng từ khác, hoặc lấy ảnh trong máy.
export default function PictureLibrary({
  word,
  onPick,
  onRemove,
  onClose,
}: {
  word: string;
  // Không lưu được thì báo lỗi
  onPick: (file: File) => Promise<void>;
  // Đang có ảnh thì có thêm nút bỏ ảnh
  onRemove?: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState(word);
  const [search, setSearch] = useState({ text: word });
  // Kết quả đi kèm lần tìm của nó, tìm lại cùng một từ vẫn là lần mới
  const [found, setFound] = useState<{
    search: { text: string };
    pictures?: Picture[];
  }>();
  const [saving, setSaving] = useState<number | "file" | "remove">();
  const [failed, setFailed] = useState(false);
  const pictures = found?.search === search ? found.pictures : undefined;
  const loading = found?.search !== search;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/pictures?q=${encodeURIComponent(search.text)}`, {
      signal: stop.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("PICTURES_UNAVAILABLE");
        return response.json();
      })
      .then((list: Picture[]) => setFound({ search, pictures: list }))
      .catch(() => {
        if (!stop.signal.aborted) setFound({ search });
      });
    return () => stop.abort();
  }, [search]);

  async function save(
    key: NonNullable<typeof saving>,
    change: () => Promise<void>,
  ) {
    setFailed(false);
    setSaving(key);
    try {
      await change();
      dialog.current?.close();
    } catch {
      setSaving(undefined);
      setFailed(true);
    }
  }

  const pick = ({ id }: Picture) =>
    save(id, async () => {
      const response = await fetch(`/api/pictures/${id}`);
      if (!response.ok) throw new Error("PICTURE_UNAVAILABLE");
      const image = await response.blob();
      await onPick(new File([image], `${id}.jpg`, { type: image.type }));
    });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Bảng này có thể mở từ trong một form khác, đừng gửi luôn form đó
    event.stopPropagation();
    if (!query.trim()) return;
    setSearch({ text: query.trim() });
  }

  return createPortal(
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={`Chọn ảnh cho từ ${word}`}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl bg-card p-5 text-left text-sm font-normal text-foreground backdrop:bg-black/40 sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-accent-dark">Chọn ảnh</h2>
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="rounded-full bg-background px-4 py-2 font-medium text-accent-dark"
        >
          Đóng
        </button>
      </div>
      <form onSubmit={handleSubmit} className="mb-4 flex gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={100}
          aria-label="Tìm ảnh bằng tiếng Anh"
          placeholder="Tìm ảnh bằng tiếng Anh"
          autoComplete="off"
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button
          type="submit"
          className="shrink-0 rounded-full bg-accent-dark px-5 py-2 font-medium text-white"
        >
          Tìm
        </button>
      </form>
      {failed && (
        <p role="alert" className="mb-3 text-red-600">
          Không lưu được, em thử lại hoặc chọn ảnh khác nhé.
        </p>
      )}
      <div aria-live="polite">
        {loading && <p className="text-foreground/70">Đang tìm ảnh...</p>}
        {!loading && !pictures && (
          <p className="text-red-600">Không tìm được ảnh, em thử lại nhé.</p>
        )}
        {pictures?.length === 0 && (
          <p className="text-foreground/70">
            {search.text
              ? "Không có ảnh cho từ này. Em thử tìm bằng từ khác."
              : "Em gõ một từ tiếng Anh để tìm ảnh."}
          </p>
        )}
      </div>
      {pictures && pictures.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {pictures.map((picture) => (
            <li key={picture.id}>
              <button
                type="button"
                disabled={saving !== undefined}
                onClick={() => pick(picture)}
                className={`block w-full overflow-hidden rounded-xl bg-background ring-accent-dark hover:ring-3 focus-visible:ring-3 ${
                  saving === picture.id ? "ring-3" : "disabled:opacity-50"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước của Pixabay */}
                <img
                  src={picture.url}
                  alt={picture.alt}
                  loading="lazy"
                  className="aspect-4/3 w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="cursor-pointer rounded-full border border-accent-dark/30 px-5 py-3 font-medium text-accent-dark has-focus-visible:outline-2">
          {saving === undefined ? "Lấy ảnh trong máy" : "Đang lưu..."}
          <input
            type="file"
            accept="image/*"
            disabled={saving !== undefined}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) save("file", () => onPick(file));
            }}
          />
        </label>
        {onRemove && (
          <button
            type="button"
            disabled={saving !== undefined}
            onClick={() => save("remove", onRemove)}
            className="rounded-full border border-red-600/30 px-5 py-3 font-medium text-red-600"
          >
            Bỏ ảnh
          </button>
        )}
        <a
          href="https://pixabay.com/"
          target="_blank"
          rel="noreferrer"
          className="text-xs text-foreground/70 underline"
        >
          Ảnh từ Pixabay
        </a>
      </div>
    </dialog>,
    document.body,
  );
}
