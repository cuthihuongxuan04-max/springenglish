import { HOMEWORK_BUCKET, type StoredFile } from "@/lib/homework";
import { createClient } from "@/lib/supabase/client";

const MAX_FILES = 10;
const MAX_MB = 10;
const MAX_AUDIO_MB = 50;
const SHRINK_OVER_BYTES = 1024 * 1024;
const MAX_IMAGE_SIDE = 2000;

const typeByExtension: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
};

export class UploadError extends Error {}

function extensionOf(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

// Ảnh chụp từ điện thoại rất nặng, thu nhỏ để nộp nhanh và đỡ tốn dung lượng
export async function shrinkImage(
  file: File,
  maxSide = MAX_IMAGE_SIDE,
): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      maxSide / Math.max(bitmap.width, bitmap.height)
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8)
    );
    if (!blob) return file;
    const name = file.name.replace(/\.[^.]*$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    // Trình duyệt không đọc được loại ảnh này thì gửi ảnh gốc
    return file;
  }
}

async function prepare(file: File): Promise<File> {
  const isImage = file.type.startsWith("image/");
  const isCommonImage = ["jpg", "jpeg", "png", "webp"].includes(
    extensionOf(file.name)
  );
  const ready =
    isImage && (file.size > SHRINK_OVER_BYTES || !isCommonImage)
      ? await shrinkImage(file)
      : file;

  const type = typeByExtension[extensionOf(ready.name)];
  if (!type) {
    throw new UploadError(
      `"${file.name}" không dùng được. Chỉ nhận file Word, PDF, ảnh hoặc audio.`
    );
  }
  const maxMb = type.startsWith("audio/") ? MAX_AUDIO_MB : MAX_MB;
  if (ready.size > maxMb * 1024 * 1024) {
    throw new UploadError(`"${file.name}" nặng quá ${maxMb} MB.`);
  }
  return new File([ready], ready.name.slice(-200), { type });
}

export async function removeFiles(files: StoredFile[]) {
  if (files.length === 0) return;
  await createClient()
    .storage.from(HOMEWORK_BUCKET)
    .remove(files.map((file) => file.path));
}

export async function uploadFiles(
  files: File[],
  folder: string
): Promise<StoredFile[]> {
  if (files.length > MAX_FILES) {
    throw new UploadError(`Chỉ gửi được tối đa ${MAX_FILES} file một lần.`);
  }

  // Xử lý lần lượt để điện thoại yếu không bị hết bộ nhớ
  const prepared: File[] = [];
  for (const file of files) prepared.push(await prepare(file));

  const bucket = createClient().storage.from(HOMEWORK_BUCKET);
  const uploaded: StoredFile[] = [];
  for (const file of prepared) {
    const path = `${folder}/${crypto.randomUUID()}.${extensionOf(file.name)}`;
    const { error } = await bucket.upload(path, file);
    if (error) {
      await removeFiles(uploaded);
      throw new UploadError(
        `Không tải lên được "${file.name}". Kiểm tra mạng rồi thử lại.`
      );
    }
    uploaded.push({ path, name: file.name });
  }
  return uploaded;
}
