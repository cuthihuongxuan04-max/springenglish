import Link from "next/link";
import { notFound } from "next/navigation";
import ConfirmButton from "@/components/confirm-button";
import PageShell from "@/components/page-shell";
import VocabStudy from "@/components/vocab-study";
import { requireStudentClass } from "@/lib/auth";
import type { VocabSet } from "@/lib/vocab";
import { deleteWordSet } from "../../actions";

// Bộ từ của riêng em, dùng được ở mọi lớp nên lớp đang mở nằm ở ?class=
export default async function StudentOwnSetPage({
  params,
  searchParams,
}: PageProps<"/student/vocabulary/mine/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { supabase, userId, studentClass } = await requireStudentClass(
    query.class,
  );
  const { data: set } = await supabase
    .from("student_word_sets")
    .select("id, title, words")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<VocabSet, { merge: false }>();
  if (!set) notFound();
  const listPath = `/student/vocabulary?class=${studentClass.id}`;

  return (
    <PageShell
      role="student"
      title={set.title}
      back={listPath}
      subtitle="Bộ từ của em"
      studentClass={studentClass}
    >
      <VocabStudy userId={userId} words={set.words} backHref={listPath} />
      <div className="mt-8 flex flex-wrap items-start gap-2 text-sm">
        <Link
          href={`/student/vocabulary/edit?class=${studentClass.id}&id=${id}`}
          className="rounded-full border border-accent-dark/30 px-4 py-2 font-medium text-accent-dark hover:bg-accent-dark/5"
        >
          Sửa bộ từ
        </Link>
        <ConfirmButton
          action={deleteWordSet.bind(null, id)}
          label="Xóa bộ từ"
          message={`Xóa bộ từ "${set.title}"? Không khôi phục lại được.`}
          danger
          href={listPath}
        />
      </div>
    </PageShell>
  );
}
