import StudyWords from "@/components/study-words";
import WordDetails from "@/components/word-details";
import { WordImages } from "@/components/word-images";
import { hasPictures } from "@/lib/pictures";
import type { VocabWord } from "@/lib/vocab";

// Học một bộ từ của lớp hoặc của em, bên dưới là cả danh sách
export default function VocabStudy({
  userId,
  words,
  backHref,
}: {
  userId: string;
  words: VocabWord[];
  backHref: string;
}) {
  return (
    <WordImages userId={userId} words={words} hasPictures={hasPictures()}>
      <StudyWords words={words} backHref={backHref} />
      <div className="mt-8">
        <WordDetails
          label={`Xem cả danh sách (${words.length} từ)`}
          words={words}
        />
      </div>
    </WordImages>
  );
}
