import { askPixabay, hasPictures, isSignedIn } from "@/lib/pictures";

// Tìm ảnh gợi ý cho một từ: /api/pictures?q=apartment
export async function GET(request: Request) {
  if (!(await isSignedIn())) return new Response(null, { status: 401 });
  const q = new URL(request.url).searchParams
    .get("q")
    ?.trim()
    .toLowerCase()
    .slice(0, 100);
  if (!q || !hasPictures()) return Response.json([]);
  try {
    const hits = await askPixabay({ q, lang: "en", per_page: "18" });
    return Response.json(
      hits.map(({ id, webformatURL, tags }) => ({
        id,
        alt: tags,
        // Bản cao 340 điểm ảnh, đủ nét cho ô nhỏ mà nhẹ
        url: webformatURL.replace("_640", "_340"),
      })),
    );
  } catch (error) {
    console.error("pictures", error instanceof Error ? error.message : error);
    return new Response(null, { status: 502 });
  }
}
