import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { sendMail } from "@/lib/email";
import { feedbackEmail, type AnswerFeedback } from "@/lib/feedback-email";
import { formatDateTime } from "@/lib/homework";

export type EmailResult = "sent" | "failed" | "off" | "nobody";

export const emailNotes: Record<EmailResult, string> = {
  sent: "Đã gửi email báo cho học sinh.",
  failed: "Bài đã giao, nhưng email báo cho học sinh chưa gửi được.",
  off: "Chưa gửi email báo học sinh vì web chưa được cài hộp thư gửi.",
  nobody: "Lớp chưa có học sinh nên không gửi email.",
};

export const announcementNotes: Record<EmailResult, string> = {
  sent: "Đã gửi thông báo và email cho cả lớp.",
  failed: "Đã gửi thông báo lên web, nhưng email chưa gửi được.",
  off: "Đã gửi thông báo lên web. Chưa có email vì web chưa được cài hộp thư gửi.",
  nobody: "Đã đăng thông báo. Lớp chưa có học sinh nên không gửi email.",
};

export const feedbackNotes: Record<EmailResult, string> = {
  sent: "Đã gửi nhận xét và email báo cho học sinh.",
  failed: "Đã gửi nhận xét, nhưng email báo cho học sinh chưa gửi được.",
  off: "Đã gửi nhận xét. Chưa có email báo vì web chưa được cài hộp thư gửi.",
  nobody: "Đã gửi nhận xét. Không có email vì học sinh chưa có địa chỉ email.",
};

const EMAIL = /^[^\s<>@]+@[^\s<>@]+$/;

function mailAccount() {
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  return user && password ? { user, password } : null;
}

// Gmail chỉ nhận tối đa 100 người mỗi thư
const MAX_RECIPIENTS = 90;

type Row = {
  profiles: { email: string | null } | null;
  classes: { name: string };
};

// Gửi cùng một thư cho cả lớp. Việc chính đã lưu rồi nên lỗi gửi thư chỉ báo lại.
async function mailClass(
  supabase: SupabaseClient,
  classId: string,
  subject: string,
  write: (className: string) => string[],
  path: string
): Promise<EmailResult> {
  const account = mailAccount();
  if (!account) return "off";

  try {
    const { data, error } = await supabase
      .from("class_members")
      .select("profiles(email), classes(name)")
      .eq("class_id", classId)
      .overrideTypes<Row[], { merge: false }>();
    if (error) throw error;
    const to = data
      .map((item) => item.profiles?.email ?? "")
      .filter((email) => EMAIL.test(email));
    if (to.length === 0) return "nobody";

    const origin = (await headers()).get("origin");
    const text = [
      "Chào em,",
      "",
      ...write(data[0].classes.name),
      ...(origin ? [`Mở tại: ${origin}${path}`] : []),
      "",
      "Spring English",
    ].join("\n");
    for (let i = 0; i < to.length; i += MAX_RECIPIENTS) {
      await sendMail(
        { to: to.slice(i, i + MAX_RECIPIENTS), subject, text },
        account
      );
    }
    return "sent";
  } catch (error) {
    console.error("Không gửi được email cho lớp:", error);
    return "failed";
  }
}

export function notifyStudents(
  supabase: SupabaseClient,
  classId: string,
  lesson: { kind: string; title: string; dueAt: string; path: string }
) {
  return mailClass(
    supabase,
    classId,
    `Bài ${lesson.kind} mới: ${lesson.title}`,
    (className) => [
      `Lớp ${className} có bài ${lesson.kind} mới: ${lesson.title}`,
      `Hạn: ${formatDateTime(lesson.dueAt)}`,
      "Em nhớ làm bài đúng hạn nhé.",
    ],
    lesson.path
  );
}

export function notifyAnnouncement(
  supabase: SupabaseClient,
  classId: string,
  content: string
) {
  return mailClass(
    supabase,
    classId,
    "Thông báo của lớp",
    (className) => [`Thông báo của lớp ${className}:`, "", content, ""],
    `/student/news?class=${classId}`
  );
}

type StudentRow = {
  profiles: { email: string | null; full_name: string | null } | null;
  classes: { name: string };
};

// Báo cho một học sinh khi giáo viên nhận xét bài luyện nói
export async function notifyFeedback(
  supabase: SupabaseClient,
  studentId: string,
  lesson: { id: string; classId: string; title: string },
  answers: AnswerFeedback[],
  redoDue: string | null
): Promise<EmailResult> {
  const account = mailAccount();
  if (!account) return "off";

  try {
    const { data, error } = await supabase
      .from("class_members")
      .select("profiles(email, full_name), classes(name)")
      .eq("class_id", lesson.classId)
      .eq("student_id", studentId)
      .maybeSingle()
      .overrideTypes<StudentRow, { merge: false }>();
    if (error) throw error;
    const email = data?.profiles?.email ?? "";
    if (!data || !EMAIL.test(email)) return "nobody";

    const origin = (await headers()).get("origin");
    const mail = feedbackEmail({
      fullName: data.profiles?.full_name,
      className: data.classes.name,
      title: lesson.title,
      answers,
      redoDue,
      url: origin && `${origin}/student/speaking/${lesson.id}`,
    });
    await sendMail({ to: [email], ...mail }, account);
    return "sent";
  } catch (error) {
    console.error("Không gửi được email báo nhận xét:", error);
    return "failed";
  }
}
