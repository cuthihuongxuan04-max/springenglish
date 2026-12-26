import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import FileLinks from "@/components/file-links";
import { formatDate, toInputTime } from "@/lib/dates";
import { linkFiles, type StoredFile } from "@/lib/homework";

type ClassDocument = {
  id: string;
  title: string;
  link: string | null;
  files: StoredFile[];
  created_at: string;
};

// Kho tài liệu của lớp, mới nhất ở trên. tools là nút của giáo viên.
export default async function ClassDocuments({
  supabase,
  classId,
  tools,
}: {
  supabase: SupabaseClient;
  classId: string;
  tools?: (item: ClassDocument) => ReactNode;
}) {
  const { data } = await supabase
    .from("class_documents")
    .select("id, title, link, files, created_at")
    .eq("class_id", classId)
    .order("created_at", { ascending: false })
    .overrideTypes<ClassDocument[], { merge: false }>();

  if (!data) {
    return (
      <p className="text-sm text-red-600">
        Không tải được tài liệu, vui lòng tải lại trang.
      </p>
    );
  }
  if (data.length === 0) {
    return (
      <p className="text-sm text-foreground/70">Lớp chưa có tài liệu nào.</p>
    );
  }
  const links = await linkFiles(
    supabase,
    data.flatMap(({ files }) => files),
  );
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {data.map((item) => (
        <li
          key={item.id}
          id={item.id}
          className="flex min-w-0 scroll-mt-4 flex-col items-start gap-2 rounded-2xl bg-background px-5 py-4 target:ring-2 target:ring-accent-dark"
        >
          <span className="max-w-full">
            <span className="block break-words font-medium">{item.title}</span>
            <span className="text-sm text-foreground/70">
              {formatDate(toInputTime(item.created_at).slice(0, 10))}
            </span>
          </span>
          <FileLinks files={item.files} links={links} />
          {item.link && (
            <a
              href={item.link}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-accent-dark underline"
            >
              Mở link
            </a>
          )}
          {tools?.(item)}
        </li>
      ))}
    </ul>
  );
}
