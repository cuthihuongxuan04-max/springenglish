import { askPixabay, hasPictures, isSignedIn } from "@/lib/pictures";

// Tải một ảnh gợi ý để lưu vào kho của web. Chỉ nhận mã số ảnh, không nhận đường link.
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/pictures/[id]">,
) {
  if (!(await isSignedIn())) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id) || !hasPictures()) {
    return new Response(null, { status: 404 });
  }
  try {
    const [hit] = await askPixabay({ id });
    if (!hit) return new Response(null, { status: 404 });
    const image = await fetch(hit.webformatURL, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const type = image.headers.get("content-type") ?? "";
    if (!image.ok || !type.startsWith("image/")) {
      throw new Error(`PICTURE_${image.status}`);
    }
    return new Response(image.body, { headers: { "Content-Type": type } });
  } catch (error) {
    console.error("pictures", error instanceof Error ? error.message : error);
    return new Response(null, { status: 502 });
  }
}
