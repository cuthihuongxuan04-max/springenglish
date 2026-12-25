import { areaOf, toRole } from "@/lib/roles";
import { aiGradingEnabled } from "@/lib/homework-ai";
import { readFrames } from "@/lib/subtitle-ai";
import { createClient } from "@/lib/supabase/server";
import { FRAMES_PER_CALL } from "@/lib/subtitles";

export const maxDuration = 120;

const MAX_IMAGE_BYTES = 200_000;

// Nhận một đoạn hình của video, trả về phụ đề đọc được. Là route chứ không phải Server
// Action để nhiều đoạn chạy cùng lúc.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).single()
    : { data: null };
  if (!profile || areaOf(toRole(profile.role)) !== "teacher") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  if (!aiGradingEnabled()) {
    return Response.json({ error: "off" }, { status: 503 });
  }

  const form = await request.formData();
  const times = form.getAll("time").map(Number);
  const images = form.getAll("frame");
  if (
    images.length === 0 ||
    images.length > FRAMES_PER_CALL ||
    images.length !== times.length ||
    times.some((time, index) => !(time >= 0) || time <= times[index - 1]) ||
    images.some(
      (image) => !(image instanceof File) || image.size > MAX_IMAGE_BYTES,
    )
  ) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }

  try {
    const frames = await Promise.all(
      (images as File[]).map(async (image, index) => ({
        time: times[index],
        image: Buffer.from(await image.arrayBuffer()).toString("base64"),
      })),
    );
    return Response.json({ cues: await readFrames(frames) });
  } catch (error) {
    console.error("AI không đọc được phụ đề:", error);
    return Response.json({ error: "failed" }, { status: 502 });
  }
}
