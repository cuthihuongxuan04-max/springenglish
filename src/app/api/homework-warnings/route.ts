import { sendHomeworkWarnings } from "@/lib/warnings";

export const maxDuration = 60;

// Vercel tự gọi mỗi sáng (lịch nằm trong vercel.json) và gửi kèm CRON_SECRET
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    return Response.json({ result: await sendHomeworkWarnings() });
  } catch (error) {
    console.error("Không xử lý được cảnh báo BTVN:", error);
    return Response.json({ result: "failed" }, { status: 500 });
  }
}
