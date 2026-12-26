import StudyWords from "@/components/study-words";
import WordDetails from "@/components/word-details";
import { WordImages } from "@/components/word-images";
import type { VocabWord } from "@/lib/vocab";

// Học một bộ từ của lớp hoặc của em, bên dưới là cả danh sách
export default function VocabStudy({
  userId,
  words,
  pickImages,
  backHref,
}: {
  userId: string;
  words: VocabWord[];
  // Bộ của em thì chọn ảnh ở chỗ sửa bộ từ, bộ của lớp thì chọn ngay trong danh sách
  pickImages?: boolean;
  backHref: string;
}) {
  return (
    <WordImages userId={userId} words={words}>
      <StudyWords words={words} backHref={backHref} />
      <div className="mt-8">
        <WordDetails
          label={`Xem cả danh sách (${words.length} từ)`}
          words={words}
          pickImages={pickImages}
        />
      </div>
    </WordImages>
  );
}
