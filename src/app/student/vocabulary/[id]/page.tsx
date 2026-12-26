import { notFound } from "next/navigation";
import PageShell from "@/components/page-shell";
import StudyWords from "@/components/study-words";
import WordList from "@/components/word-list";
import { requireArea, requireStudentClass } from "@/lib/auth";
import type { VocabSet } from "@/lib/vocab";

export default async function StudentVocabSetPage({
  params,
}: PageProps<"/student/vocabulary/[id]">) {
  const { supabase } = await requireArea("student");
  const { data: set } = await supabase
    .from("vocab_sets")
    .select("id, title, words, class_id")
    .eq("id", (await params).id)
    .maybeSingle()
    .overrideTypes<VocabSet & { class_id: string }, { merge: false }>();
  if (!set) notFound();
  const { studentClass } = await requireStudentClass(set.class_id);
  const listPath = `/student/vocabulary?class=${studentClass.id}`;

  return (
    <PageShell
      role="student"
      title={set.title}
      back={listPath}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      <StudyWords words={set.words} backHref={listPath} />
      <details className="mt-8">
        <summary className="cursor-pointer font-medium text-accent-dark">
          Xem cả danh sách ({set.words.length} từ)
        </summary>
        <div className="mt-3">
          <WordList words={set.words} />
        </div>
      </details>
    </PageShell>
  );
}
