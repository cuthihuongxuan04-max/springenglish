import type { SupabaseClient } from "@supabase/supabase-js";
import { badgesFor } from "@/lib/vocab";

type Streak = {
  current_days: number;
  longest_days: number;
  studied_today: boolean;
};

// Số ngày học liên tiếp và huy hiệu của học sinh đang đăng nhập
export default async function StudyStreak({
  supabase,
}: {
  supabase: SupabaseClient;
}) {
  const { data } = await supabase.rpc("my_streak");
  const streak = (data as Streak[] | null)?.[0];
  if (!streak) return null;

  return (
    <section
      aria-label="Chuỗi ngày học"
      className="mt-8 rounded-2xl bg-background px-5 py-4"
    >
      <div className="flex items-center gap-3">
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={`size-10 shrink-0 ${streak.current_days > 0 ? "text-orange-500" : "text-foreground/30"}`}
          fill="currentColor"
        >
          <path d="M13 2c.6 3.4-1 5.2-2.7 7C8.7 10.7 7 12.4 7 15a5.5 5.5 0 0 0 11 0c0-2.2-.9-4-2.1-5.5-.2 1.2-.8 2.1-1.80 2.7C14.60 8.70 15 5 13 2Z" />
        </svg>
        <p>
          <span className="block text-lg font-bold text-accent-dark">
            {streak.current_days} ngày học liên tiếp
          </span>
          <span className="block text-sm text-foreground/70">
            {streak.studied_today
              ? "Hôm nay em đã học rồi"
              : "Làm bài hoặc ôn từ hôm nay để tính thêm một ngày"}
          </span>
        </p>
      </div>
      <ul className="mt-4 flex flex-wrap gap-2 text-sm font-medium">
        {badgesFor(streak.longest_days).map(({ days, earned }) => (
          <li
            key={days}
            aria-label={`Huy hiệu ${days} ngày, ${earned ? "đã đạt" : "chưa đạt"}`}
            className={`rounded-full border px-3 py-1.5 ${
              earned
                ? "border-accent-dark bg-accent-dark text-white"
                : "border-dashed border-accent-dark/30 text-foreground/60"
            }`}
          >
            {earned && "★ "}
            {days} ngày
          </li>
        ))}
      </ul>
    </section>
  );
}
