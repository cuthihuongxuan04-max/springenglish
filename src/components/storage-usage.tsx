import type { SupabaseClient } from "@supabase/supabase-js";

// Gói Supabase miễn phí. Nâng gói thì sửa số này.
const LIMIT_BYTES = 1024 ** 3;
const NEARLY_FULL = 80;

export async function loadStorageUsed(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc("storage_used");
  return error || data === null ? null : Number(data);
}

const formatGb = (bytes: number) =>
  (bytes / 1024 ** 3).toLocaleString("vi-VN", { maximumFractionDigits: 2 });

// Kho chứa video, audio và file bài nộp của mọi lớp. Gần đầy thì hiện màu đỏ ở đầu trang,
// còn bình thường thì nằm cuối trang.
export default async function StorageUsage({
  used: loading,
  place,
}: {
  used: ReturnType<typeof loadStorageUsed>;
  place: "top" | "bottom";
}) {
  const used = await loading;
  if (used === null) return null;
  const percent = Math.round((used / LIMIT_BYTES) * 100);
  const nearlyFull = percent >= NEARLY_FULL;
  if (nearlyFull !== (place === "top")) return null;
  return (
    <div
      className={`rounded-2xl border px-4 py-3 text-sm ${
        nearlyFull
          ? "mb-6 border-red-600/40 bg-red-50"
          : "mt-8 border-accent-dark/20"
      }`}
    >
      <p className={`font-medium ${nearlyFull ? "text-red-600" : ""}`}>
        {nearlyFull ? "Kho file sắp đầy: đã" : "Kho file: đã"} dùng {percent}% (
        {formatGb(used)}/{formatGb(LIMIT_BYTES)} GB)
      </p>
      <div
        role="progressbar"
        aria-label="Kho file đã dùng"
        aria-valuenow={Math.min(percent, 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-2 overflow-hidden rounded-full bg-accent-dark/10"
      >
        <div
          className={`h-full rounded-full ${nearlyFull ? "bg-red-600" : "bg-accent-dark"}`}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>
      {nearlyFull && (
        <p className="mt-2">
          Đầy thì học sinh có thể không nộp được video và file. Bạn xóa bớt bài
          cũ, hoặc nâng gói Supabase.
        </p>
      )}
    </div>
  );
}
