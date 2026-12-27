import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

type Item = { class_id: string; student_id: string; email: string | null };
export type SendResult = { sent: number; failed: number } | "off";

// Số thư gửi cùng lúc
const PARALLEL = 5;

// Các bài của một học sinh trong một lớp được gộp vào một thư. Gửi xong mới đánh dấu là đã gửi.
export async function mailStudents<T extends Item>({
  collect,
  write,
  mark,
  name,
}: {
  collect: (
    supabase: SupabaseClient,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  write: (
    items: T[],
    siteUrl: string | null,
  ) => { subject: string; text: string };
  mark: (
    supabase: SupabaseClient,
    studentId: string,
    items: T[],
  ) => PromiseLike<{ error: { message: string } | null }>;
  // Để ghi vào nhật ký khi có lỗi
  name: string;
}): Promise<SendResult> {
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const supabase = createAdminClient();
  // Chưa gửi được thư thì cũng chưa ghi nhận gì
  if (!user || !password || !supabase) return "off";

  const { data, error } = await collect(supabase);
  if (error) throw new Error(error.message);

  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const siteUrl = domain ? `https://${domain}` : null;
  const groups = [
    ...Map.groupBy(
      data as T[],
      (item) => `${item.class_id}/${item.student_id}`,
    ).values(),
  ];
  let sent = 0;
  for (let i = 0; i < groups.length; i += PARALLEL) {
    const results = await Promise.allSettled(
      groups.slice(i, i + PARALLEL).map(async (items) => {
        const { email, student_id: studentId } = items[0];
        if (!email || !/^[^\s<>@]+@[^\s<>@]+$/.test(email)) {
          throw new Error("Học sinh chưa có email hợp lệ");
        }
        await sendMail(
          { to: [email], ...write(items, siteUrl) },
          { user, password },
        );
        const { error: markError } = await mark(supabase, studentId, items);
        if (markError) throw new Error(markError.message);
      }),
    );
    for (const result of results) {
      if (result.status === "fulfilled") sent++;
      else console.error(`Không gửi được ${name}:`, result.reason);
    }
  }
  return { sent, failed: groups.length - sent };
}
