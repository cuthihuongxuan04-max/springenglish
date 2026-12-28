import { sendBackups } from "@/lib/auto-backup";
import { sendDueReminders } from "@/lib/reminders";
import { sendHomeworkWarnings } from "@/lib/warnings";

export const maxDuration = 60;

// Vercel tự gọi mỗi sáng (lịch nằm trong vercel.json) và gửi kèm CRON_SECRET
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Việc này lỗi thì việc kia vẫn chạy
  const run = async (name: string, send: typeof sendDueReminders) => {
    try {
      return await send();
    } catch (error) {
      console.error(`Không xử lý được ${name}:`, error);
      return "failed";
    }
  };
  const result = await run("cảnh báo BTVN", () => sendHomeworkWarnings());
  const reminders = await run("thư nhắc hạn", sendDueReminders);
  const backups = await run("bản sao lưu", sendBackups);
  const failed = [result, reminders, backups].includes("failed");
  return Response.json(
    { result, reminders, backups },
    { status: failed ? 500 : 200 },
  );
}
