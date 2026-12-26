import { notFound } from "next/navigation";
import PageShell from "@/components/page-shell";
import WordSetForm from "@/components/word-set-form";
import { requireStudentClass } from "@/lib/auth";
import type { VocabSet } from "@/lib/vocab";

// Tạo bộ từ mới, hoặc sửa bộ có mã ở ?id=
export default async function StudentWordSetEditPage({
  searchParams,
}: PageProps<"/student/vocabulary/edit">) {
  const params = await searchParams;
  const { supabase, studentClass } = await requireStudentClass(params.class);
  const { data: set } = params.id
    ? await supabase
        .from("student_word_sets")
        .select("id, title, words")
        .eq("id", String(params.id))
        .maybeSingle()
        .overrideTypes<VocabSet, { merge: false }>()
    : { data: null };
  if (params.id && !set) notFound();
  const query = `?class=${studentClass.id}`;

  return (
    <PageShell
      role="student"
      title={set ? "Sửa bộ từ" : "Tạo bộ từ"}
      back={
        set
          ? `/student/vocabulary/mine/${set.id}${query}`
          : `/student/vocabulary${query}`
      }
      studentClass={studentClass}
    >
      <WordSetForm classId={studentClass.id} set={set ?? undefined} />
    </PageShell>
  );
}
