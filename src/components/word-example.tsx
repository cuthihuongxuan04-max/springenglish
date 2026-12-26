import { hideWord } from "@/lib/hide-word";
import type { VocabWord } from "@/lib/vocab";

// Câu ví dụ ở mặt nghĩa của thẻ, từ đang học bị đục đi
export default function WordExample({ card }: { card: VocabWord }) {
  if (!card.example) return null;
  return (
    <span lang="en" className="text-base text-foreground/80">
      {hideWord(card.example, card.word)}
    </span>
  );
}
