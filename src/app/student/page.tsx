import Link from "next/link";
import InstallApp from "@/components/install-app";
import PageShell from "@/components/page-shell";
import SingleFieldForm from "@/components/single-field-form";
import StudyStreak from "@/components/study-streak";
import { requireArea, studentClassPath } from "@/lib/auth";
import { joinClass } from "./actions";

export default async function StudentPage() {
  const { supabase, displayName } = await requireArea("student");

  const { data: classes, error } = await supabase
    .from("classes")
    .select("id, name, grade")
    .order("name");

  return (
    <PageShell role="student" title="Lớp của em" subtitle={displayName}>
      <div className="flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách lớp, vui lòng tải lại trang.
          </p>
        )}
        {classes?.length === 0 && (
          <p className="text-sm text-foreground/70">
            Em chưa tham gia lớp nào. Nhập mã lớp ở dưới để bắt đầu học.
          </p>
        )}
        {classes && classes.length > 0 && (
          <p className="text-sm text-foreground/70">Bấm vào lớp để học.</p>
        )}
        {classes?.map((item) => (
          <Link
            key={item.id}
            href={studentClassPath(item)}
            className="flex items-center justify-between gap-4 rounded-2xl bg-background px-5 py-5 font-medium text-accent-dark hover:bg-accent/40"
          >
            <span className="min-w-0 break-words">{item.name}</span>
            <span className="shrink-0 text-sm">Vào lớp</span>
          </Link>
        ))}
      </div>
      {classes && classes.length > 0 && <StudyStreak supabase={supabase} />}

      <div className="mt-8">
        <SingleFieldForm
          action={joinClass}
          name="classCode"
          label="Vào lớp mới bằng mã giáo viên gửi"
          buttonLabel="Tham gia"
          maxLength={10}
          inputClassName="uppercase"
        />
      </div>
      <InstallApp />
    </PageShell>
  );
}
