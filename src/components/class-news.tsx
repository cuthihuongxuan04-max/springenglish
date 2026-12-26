import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import TextWithLinks from "@/components/text-with-links";
import { formatDateTime } from "@/lib/homework";

type Announcement = { id: string; content: string; created_at: string };

// Các thông báo của lớp, mới nhất ở trên. tools là nút của giáo viên.
export default async function ClassNews({
  supabase,
  classId,
  tools,
}: {
  supabase: SupabaseClient;
  classId: string;
  tools?: (id: string) => ReactNode;
}) {
  const { data } = await supabase
    .from("announcements")
    .select("id, content, created_at")
    .eq("class_id", classId)
    .order("created_at", { ascending: false })
    .limit(100)
    .overrideTypes<Announcement[], { merge: false }>();

  if (!data) {
    return (
      <p className="text-sm text-red-600">
        Không tải được thông báo, vui lòng tải lại trang.
      </p>
    );
  }
  if (data.length === 0) {
    return (
      <p className="text-sm text-foreground/70">Lớp chưa có thông báo nào.</p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {data.map(({ id, content, created_at }) => (
        <li
          key={id}
          id={id}
          className="flex scroll-mt-4 flex-col items-start gap-2 rounded-2xl bg-background px-5 py-4 target:ring-2 target:ring-accent-dark"
        >
          <span className="text-sm text-foreground/70">
            {formatDateTime(created_at)}
          </span>
          <TextWithLinks text={content} />
          {tools?.(id)}
        </li>
      ))}
    </ul>
  );
}
