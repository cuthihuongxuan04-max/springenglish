"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import PictureLibrary from "@/components/picture-library";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/upload-homework";

const BUCKET = "word-images";
const MAX_SIDE = 800;
const URL_SECONDS = 3 * 60 * 60;

const keyOf = (word: string) => word.trim().toLowerCase();

type Images = {
  hasPictures: boolean;
  urls: Record<string, string>;
  // Bỏ trống file là gỡ ảnh
  change: (word: string, file?: File) => Promise<void>;
};
const ImagesContext = createContext<Images | null>(null);

// Ảnh em tự chèn cho các từ bên trong. Tải sau khi trang đã hiện để không phải chờ.
export function WordImages({
  userId,
  words,
  hasPictures,
  children,
}: {
  userId: string;
  // Có kho ảnh gợi ý hay chỉ lấy được ảnh trong máy
  hasPictures: boolean;
  words: { word: string }[];
  children: ReactNode;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let left = false;
    async function load() {
      const supabase = createClient();
      const { data } = await supabase.from("word_images").select("word, path");
      const shown = new Set(words.map(({ word }) => keyOf(word)));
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
    let image: File | undefined;
    let path: string | null = null;
    if (file) {
      image = await shrinkImage(file, MAX_SIDE);
      if (image.type !== "image/jpeg") throw new Error("NOT_AN_IMAGE");
      path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await bucket.upload(path, image);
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
      if (image) next[keyOf(word)] = URL.createObjectURL(image);
      else delete next[keyOf(word)];
      return next;
    });
    if (oldPath) await bucket.remove([oldPath]).catch(() => {});
  }

  return (
    <ImagesContext value={{ hasPictures, urls, change }}>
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
  const url = useContext(ImagesContext)?.urls[keyOf(word)];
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

const buttonClass =
  "cursor-pointer rounded-full border border-accent-dark/20 px-4 py-2 font-medium text-accent-dark has-focus-visible:outline-2";

export function WordImageButton({ word }: { word: string }) {
  const images = useContext(ImagesContext);
  const [error, setError] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!images) return null;
  const has = Boolean(images.urls[keyOf(word)]);

  function change(file?: File) {
    setError(false);
    startTransition(async () => {
      try {
        await images!.change(word, file);
      } catch {
        setError(true);
      }
    });
  }

  return (
    <>
      {images.hasPictures ? (
        <button
          type="button"
          onClick={() => setChoosing(true)}
          disabled={pending}
          className={buttonClass}
        >
          {pending ? "Đang lưu..." : has ? "Đổi ảnh" : "Chèn ảnh"}
        </button>
      ) : (
        <label className={buttonClass}>
          {pending ? "Đang lưu..." : has ? "Đổi ảnh" : "Chèn ảnh"}
          <input
            type="file"
            accept="image/*"
            disabled={pending}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) change(file);
            }}
          />
        </label>
      )}
      {choosing && (
        <PictureLibrary
          word={word}
          onPick={(file) =>
            images.change(word, file).then(
              () => true,
              () => false,
            )
          }
          onClose={() => setChoosing(false)}
        />
      )}
      {has && !pending && (
        <button type="button" onClick={() => change()} className={buttonClass}>
          Bỏ ảnh
        </button>
      )}
      {error && (
        <span role="alert" className="text-red-600">
          Không lưu được ảnh, em thử lại hoặc chọn ảnh khác nhé.
        </span>
      )}
    </>
  );
}
