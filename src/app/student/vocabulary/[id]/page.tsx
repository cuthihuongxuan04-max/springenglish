import { notFound } from "next/navigation";
import PageShell from "@/components/page-shell";
import StudyWords from "@/components/study-words";
import WordDetails from "@/components/word-details";
import { WordImages } from "@/components/word-images";
import { requireArea, requireStudentClass } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hasPictures } from "@/lib/pictures";
import type { VocabSet } from "@/lib/vocab";

export default async function StudentVocabSetPage({
  params,
}: PageProps<"/student/vocabulary/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ userId }, { data: set }] = await Promise.all([
    requireArea("student"),
    supabase
      .from("vocab_sets")
      .select("id, title, words, class_id")
      .eq("id", id)
      .maybeSingle()
      .overrideTypes<VocabSet & { class_id: string }, { merge: false }>(),
  ]);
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
      <WordImages userId={userId} words={set.words} hasPictures={hasPictures()}>
        <StudyWords words={set.words} backHref={listPath} />
        <div className="mt-8">
          <WordDetails
            label={`Xem cả danh sách (${set.words.length} từ)`}
            words={set.words}
          />
        </div>
      </WordImages>
    </PageShell>
  );
}
