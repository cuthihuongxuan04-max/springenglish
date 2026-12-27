import { formatDateTime, stageLabels } from "@/lib/homework";
import { shortName } from "@/lib/progress";
import { mailStudents } from "@/lib/student-mail";

export type Reminder = {
  kind: "homework" | "lesson" | "vocab";
  work_id: string;
  student_id: string;
  title: string;
  stage: string | null;
  due_at: string;
  class_id: string;
  class_name: string;
  email: string | null;
  full_name: string | null;
};

const paths = { homework: "homework", lesson: "speaking", vocab: "vocabulary" };
const labelOf = ({ kind, stage }: Reminder) =>
  stage ? stageLabels[stage] : kind === "vocab" ? "Học từ vựng" : "Luyện nói";

export function reminderEmail(items: Reminder[], siteUrl: string | null) {
  const { class_name: className, full_name: fullName } = items[0];
  return {
    subject: `Nhắc em: ${items.length} bài sắp đến hạn, lớp ${className}`,
    text: [
      `Chào ${shortName(fullName)},`,
      "",
      `Em còn ${items.length} bài chưa xong ở lớp ${className}:`,
      ...items.flatMap((item) => [
        `- ${item.title} (${labelOf(item)}, hạn ${formatDateTime(item.due_at)})`,
        ...(siteUrl
          ? [
              `  Làm bài tại: ${siteUrl}/student/${paths[item.kind]}/${item.work_id}`,
            ]
          : []),
      ]),
      "",
      "Em nhớ làm xong trước hạn nhé.",
      "",
      "Spring English",
    ].join("\n"),
  };
}

// Nhắc những em còn bài sắp đến hạn mà chưa làm xong
export function sendDueReminders() {
  return mailStudents<Reminder>({
    name: "thư nhắc hạn",
    collect: (supabase) => supabase.rpc("collect_due_reminders"),
    write: reminderEmail,
    mark: (supabase, studentId, items) =>
      supabase.rpc("mark_due_reminders_sent", {
        p_student_id: studentId,
        p_work_ids: items.map((item) => item.work_id),
      }),
  });
}
