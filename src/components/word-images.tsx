"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import PictureLibrary from "@/components/picture-library";
import { HOMEWORK_BUCKET } from "@/lib/homework";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/upload-homework";

const BUCKET = "word-images";
const MAX_SIDE = 800;
const URL_SECONDS = 3 * 60 * 60;

export const imageKey = (word: string) => word.trim().toLowerCase();

type Images = {
  // Ảnh em tự chọn đè lên ảnh giáo viên chọn. Ảnh giáo viên tìm được bằng cả đường dẫn của nó.
  urls: Record<string, string>;
  own: Record<string, string>;
  // Ảnh đã qua prepare(). Bỏ trống file là gỡ ảnh.
  change: (word: string, file?: File) => Promise<void>;
};
export const ImagesContext = createContext<Images | null>(null);

type Client = ReturnType<typeof createClient>;

async function signImages(
  supabase: Client,
  bucket: string,
  images: { word: string; path: string }[],
) {
  if (images.length === 0) return {};
  const { data } = await supabase.storage.from(bucket).createSignedUrls(
    images.map(({ path }) => path),
    URL_SECONDS,
  );
  return Object.fromEntries(
    images.flatMap(({ word, path }, index) => {
      const url = data?.[index]?.signedUrl;
      return url
        ? [
            [imageKey(word), url],
            [path, url],
          ]
        : [];
    }),
  );
}

async function loadOwn(supabase: Client, words: { word: string }[]) {
  const { data } = await supabase.from("word_images").select("word, path");
  const shown = new Set(words.map(({ word }) => imageKey(word)));
  return signImages(
    supabase,
    BUCKET,
    data?.filter(({ word }) => shown.has(word)) ?? [],
  );
}

// Ảnh cho các từ bên trong: ảnh giáo viên chọn cho cả lớp và ảnh em tự chọn.
// Tải sau khi trang đã hiện để không phải chờ.
export function WordImages({
  userId,
  words,
  children,
}: {
  // Mã học sinh. Trang của giáo viên thì bỏ trống.
  userId?: string;
  words: { word: string; image?: string }[];
  children: ReactNode;
}) {
  const [shared, setShared] = useState<Record<string, string>>({});
  const [own, setOwn] = useState<Record<string, string>>({});

  useEffect(() => {
    let left = false;
    const supabase = createClient();
    signImages(
      supabase,
      HOMEWORK_BUCKET,
      words.flatMap(({ word, image }) =>
        image ? [{ word, path: image }] : [],
      ),
    )
      .then((urls) => !left && setShared(urls))
      .catch(() => {});
    if (userId) {
      loadOwn(supabase, words)
        // Ảnh em vừa chèn trong lúc chờ thì giữ
        .then((urls) => !left && setOwn((before) => ({ ...urls, ...before })))
        .catch(() => {});
    }
    return () => {
      left = true;
    };
  }, [userId, words]);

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
    setOwn((before) => {
      const next = { ...before };
      if (file) next[imageKey(word)] = URL.createObjectURL(file);
      else delete next[imageKey(word)];
      return next;
    });
    if (oldPath) await bucket.remove([oldPath]).catch(() => {});
  }

  return (
    <ImagesContext value={{ urls: { ...shared, ...own }, own, change }}>
      {children}
    </ImagesContext>
  );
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
  removable = Boolean(url),
  onChange,
}: {
  word: string;
  url?: string;
  removable?: boolean;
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
          onRemove={removable ? () => onChange() : undefined}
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
      // Ảnh của giáo viên thì em đổi được cho riêng mình, không bỏ được
      removable={imageKey(word) in images.own}
      onChange={(file) => images.change(word, file)}
    />
  );
}
