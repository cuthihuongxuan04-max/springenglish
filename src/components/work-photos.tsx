import { isImage, type LinkedFile, type StoredFile } from "@/lib/homework";

// Ảnh chụp vở hiện luôn để giáo viên vừa xem vừa chấm. Bấm vào ảnh để xem to.
// Chỉ tải khi giáo viên mở bài của em đó.
export default function WorkPhotos({
  files,
  links,
}: {
  files: StoredFile[];
  links: Map<string, LinkedFile>;
}) {
  const photos = files.filter(isImage).flatMap(({ path, name }) => {
    const url = links.get(path)?.url;
    return url ? [{ url, name }] : [];
  });
  if (photos.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      {photos.map(({ url, name }) => (
        <a key={url} href={url} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- link tạm của kho riêng tư */}
          <img
            src={url}
            alt={name}
            loading="lazy"
            className="w-full rounded-xl border border-accent-dark/20"
          />
        </a>
      ))}
    </div>
  );
}
