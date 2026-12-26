"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import PictureLibrary from "@/components/picture-library";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/upload-homework";

const BUCKET = "word-images";
const MAX_SIDE = 800;
const URL_SECONDS = 3 * 60 * 60;

export const imageKey = (word: string) => word.trim().toLowerCase();

type Images = {
  urls: Record<string, string>;
  // Ảnh đã qua prepare(). Bỏ trống file là gỡ ảnh.
  change: (word: string, file?: File) => Promise<void>;
};
export const ImagesContext = createContext<Images | null>(null);

// Ảnh em tự chèn cho các từ bên trong. Tải sau khi trang đã hiện để không phải chờ.
export function WordImages({
  userId,
  words,
  children,
}: {
  userId: string;
  words: { word: string }[];
  children: ReactNode;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let left = false;
    async function load() {
      const supabase = createClient();
      const { data } = await supabase.from("word_images").select("word, path");
      const shown = new Set(words.map(({ word }) => imageKey(word)));
      const images = data?.filter(({ word }) => shown.has(word)) ?? [];
      if (images.length === 0) return;
      const { data: signed } = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(
          images.map(({ path }) => path),
          URL_SECONDS,
        );
      if (left || !signed) return;
      const loaded = Object.fromEntries(
        images.flatMap(({ word }, index) =>
          signed[index]?.signedUrl ? [[word, signed[index].signedUrl]] : [],
        ),
      );
      // Ảnh em vừa chèn trong lúc chờ thì giữ
      setUrls((before) => ({ ...loaded, ...before }));
    }
    load().catch(() => {});
    return () => {
      left = true;
    };
  }, [words]);

  async function change(word: string, file?: File) {
    const supabase = createClient();
    const bucket = supabase.storage.from(BUCKET);
    let path: string | null = null;
    if (file) {
      path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await bucket.upload(path, file);
      if (error) throw error;
    }
    const { data: oldPath, error } = await supabase.rpc("set_word_image", {
      p_word: word,
      p_path: path,
    });
    if (error) {
      if (path) await bucket.remove([path]);
      throw error;
    }
    setUrls((before) => {
      const next = { ...before };
      if (file) next[imageKey(word)] = URL.createObjectURL(file);
      else delete next[imageKey(word)];
      return next;
    });
    if (oldPath) await bucket.remove([oldPath]).catch(() => {});
  }

  return <ImagesContext value={{ urls, change }}>{children}</ImagesContext>;
}

export function WordImage({
  word,
  className,
}: {
  word: string;
  className: string;
}) {
  const url = useContext(ImagesContext)?.urls[imageKey(word)];
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- link tạm của kho riêng tư
    <img
      src={url}
      alt=""
      className={`max-w-full rounded-xl object-contain ${className}`}
    />
  );
}

async function prepare(file: File) {
  const image = await shrinkImage(file, MAX_SIDE);
  if (image.type !== "image/jpeg") throw new Error("NOT_AN_IMAGE");
  return image;
}

// Nút hình máy ảnh, có ảnh rồi thì nút hiện ảnh đó. Bấm vào để chọn, đổi hoặc bỏ ảnh.
export function ImageButton({
  word,
  url,
  onChange,
}: {
  word: string;
  url?: string;
  onChange: (file?: File) => Promise<void>;
}) {
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={url ? `Đổi ảnh của ${word}` : `Chọn ảnh ${word}`}
        title={url ? "Đổi ảnh" : "Chọn ảnh"}
        onClick={() => setChoosing(true)}
        className="inline-flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-accent-dark/20 bg-card text-accent-dark hover:bg-accent/40"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước hoặc link tạm của kho riêng tư
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        )}
      </button>
      {choosing && (
        <PictureLibrary
          word={word}
          onPick={async (file) => onChange(await prepare(file))}
          onRemove={url ? () => onChange() : undefined}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  );
}

// Chọn là lưu ngay
export function WordImageButton({ word }: { word: string }) {
  const images = useContext(ImagesContext);
  if (!images) return null;
  return (
    <ImageButton
      word={word}
      url={images.urls[imageKey(word)]}
      onChange={(file) => images.change(word, file)}
    />
  );
}
