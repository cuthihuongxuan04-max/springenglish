import { createClient } from "@/lib/supabase/server";

// Kho ảnh gợi ý cho thẻ từ, lấy từ Pixabay. Khóa chỉ nằm ở máy chủ.
const API = "https://pixabay.com/api/";
const DAY_SECONDS = 24 * 60 * 60;

type Hit = { id: number; webformatURL: string; tags: string };

export const hasPictures = () => Boolean(process.env.PIXABAY_API_KEY);

export async function isSignedIn() {
  const { data } = await (await createClient()).auth.getClaims();
  return Boolean(data?.claims);
}

// Pixabay yêu cầu giữ lại kết quả 24 giờ, không hỏi lại cùng một câu
export async function askPixabay(params: Record<string, string>) {
  const query = new URLSearchParams({
    key: process.env.PIXABAY_API_KEY ?? "",
    safesearch: "true",
    ...params,
  });
  const response = await fetch(`${API}?${query}`, {
    next: { revalidate: DAY_SECONDS },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`PIXABAY_${response.status}`);
  return ((await response.json()) as { hits: Hit[] }).hits;
}
