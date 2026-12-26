import PageShell from "@/components/page-shell";
import StudyWords from "@/components/study-words";
import { WordImages } from "@/components/word-images";
import { requireStudentClass } from "@/lib/auth";
import { todayInVietnam } from "@/lib/dates";
import { hasPictures } from "@/lib/pictures";
import type { VocabWord } from "@/lib/vocab";

// Mỗi lượt ôn không quá dài, hết lượt thì vào ôn tiếp
const MAX_PER_ROUND = 30;

export default async function StudentReviewWordsPage({
  searchParams,
}: PageProps<"/student/vocabulary/review">) {
  const { supabase, userId, studentClass } = await requireStudentClass(
    (await searchParams).class,
  );
  const { data: words } = await supabase
    .from("word_cards")
    .select("word, ipa, meaning")
    .lte("due_on", todayInVietnam())
    .order("due_on")
    .order("word")
    .limit(MAX_PER_ROUND)
    .overrideTypes<VocabWord[], { merge: false }>();
  const listPath = `/student/vocabulary?class=${studentClass.id}`;

  return (
    <PageShell
      role="student"
      title="Ôn hôm nay"
      back={listPath}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      {!words && (
        <p className="text-sm text-red-600">
          Không tải được từ, em tải lại trang nhé.
        </p>
      )}
      {words?.length === 0 && (
        <p className="text-foreground/70">Hôm nay không có từ nào cần ôn.</p>
      )}
      {words && words.length > 0 && (
        <WordImages userId={userId} words={words} hasPictures={hasPictures()}>
          <StudyWords words={words} backHref={listPath} />
        </WordImages>
      )}
    </PageShell>
  );
}
