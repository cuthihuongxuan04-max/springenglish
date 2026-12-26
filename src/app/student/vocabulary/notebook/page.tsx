import ConfirmButton from "@/components/confirm-button";
import PageShell from "@/components/page-shell";
import { WordImages } from "@/components/word-images";
import WordList from "@/components/word-list";
import { requireStudentClass } from "@/lib/auth";
import type { VocabWord } from "@/lib/vocab";
import { addExtras } from "@/lib/word-extras";
import { removeWord } from "../actions";

export default async function StudentNotebookPage({
  searchParams,
}: PageProps<"/student/vocabulary/notebook">) {
  const { supabase, userId, studentClass } = await requireStudentClass(
    (await searchParams).class,
  );
  const { data } = await supabase
    .from("word_cards")
    .select("word, ipa, meaning")
    .eq("saved", true)
    .order("created_at", { ascending: false })
    .overrideTypes<VocabWord[], { merge: false }>();
  const words = await addExtras(supabase, data);

  return (
    <PageShell
      role="student"
      title="Sổ từ của em"
      back={`/student/vocabulary?class=${studentClass.id}`}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      {!words && (
        <p className="text-sm text-red-600">
          Không tải được sổ từ, em tải lại trang nhé.
        </p>
      )}
      {words?.length === 0 && (
        <p className="text-foreground/70">
          Sổ chưa có từ nào. Khi đọc bài, em nhấn đúp vào từ rồi bấm Lưu vào sổ
          từ.
        </p>
      )}
      {words && words.length > 0 && (
        <WordImages userId={userId} words={words}>
          <WordList
            words={words}
            pickImages
            tools={(word) => (
              <ConfirmButton action={removeWord.bind(null, word)} label="Bỏ" />
            )}
          />
        </WordImages>
      )}
    </PageShell>
  );
}
