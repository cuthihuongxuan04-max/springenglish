import { notFound } from "next/navigation";
import PageShell from "@/components/page-shell";
import { WordImages } from "@/components/word-images";
import WordSetForm from "@/components/word-set-form";
import { requireStudentClass } from "@/lib/auth";
import type { VocabSet } from "@/lib/vocab";

// Sửa bộ từ có mã ở ?id=. Tạo bộ mới thì làm ngay ở trang Từ vựng.
export default async function StudentWordSetEditPage({
  searchParams,
}: PageProps<"/student/vocabulary/edit">) {
  const params = await searchParams;
  const { supabase, userId, studentClass } = await requireStudentClass(
    params.class,
  );
  const { data: set } = await supabase
    .from("student_word_sets")
    .select("id, title, words")
    .eq("id", String(params.id))
    .maybeSingle()
    .overrideTypes<VocabSet, { merge: false }>();
  if (!set) notFound();

  return (
    <PageShell
      role="student"
      title="Sửa bộ từ"
      back={`/student/vocabulary/mine/${set.id}?class=${studentClass.id}`}
      studentClass={studentClass}
    >
      <WordImages userId={userId} words={set.words}>
        <WordSetForm classId={studentClass.id} set={set} />
      </WordImages>
    </PageShell>
  );
}
