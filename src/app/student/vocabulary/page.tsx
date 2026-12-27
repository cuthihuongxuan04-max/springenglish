import Link from "next/link";
import DueDate from "@/components/due-date";
import OwnSetForm from "@/components/own-set-form";
import PageShell from "@/components/page-shell";
import { WordImages } from "@/components/word-images";
import { requireStudentClass, studentClassPath } from "@/lib/auth";
import { todayInVietnam } from "@/lib/dates";
import type {
  ClassVocabSet,
  VocabProgress,
  VocabSetSummary,
} from "@/lib/vocab";

const noWords: never[] = [];

export default async function StudentVocabularyPage({
  searchParams,
}: PageProps<"/student/vocabulary">) {
  const { supabase, userId, studentClass } = await requireStudentClass(
    (await searchParams).class,
  );
  const [
    { data: sets },
    { data: ownSets },
    { count: due },
    { count: saved },
    { data: progress },
  ] = await Promise.all([
    supabase
      .from("vocab_sets")
      .select("id, title, word_count, due_at")
      .eq("class_id", studentClass.id)
      .order("created_at", { ascending: false })
      .overrideTypes<ClassVocabSet[], { merge: false }>(),
    supabase
      .from("student_word_sets")
      .select("id, title, word_count")
      .order("created_at", { ascending: false })
      .overrideTypes<VocabSetSummary[], { merge: false }>(),
    supabase
      .from("word_cards")
      .select("word", { count: "exact", head: true })
      .lte("due_on", todayInVietnam()),
    supabase
      .from("word_cards")
      .select("word", { count: "exact", head: true })
      .eq("saved", true),
    supabase.rpc("vocab_progress", { p_class_id: studentClass.id }),
  ]);
  const studied = new Map(
    ((progress ?? []) as VocabProgress[]).map((row) => [row.set_id, row]),
  );
  const query = `?class=${studentClass.id}`;

  return (
    <PageShell
      role="student"
      title="Từ vựng"
      back={studentClassPath(studentClass)}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      <div className="mb-8 grid gap-3 sm:grid-cols-2">
        {due ? (
          <Link
            href={`/student/vocabulary/review${query}`}
            className="flex items-center justify-between gap-3 rounded-2xl bg-accent-dark px-5 py-4 font-medium text-white"
          >
            Ôn hôm nay
            <span>{due} từ</span>
          </Link>
        ) : (
          <p className="rounded-2xl bg-background px-5 py-4 text-foreground/70">
            Hôm nay không có từ nào cần ôn
          </p>
        )}
        <Link
          href={`/student/vocabulary/notebook${query}`}
          className="flex items-center justify-between gap-3 rounded-2xl bg-background px-5 py-4 font-medium text-accent-dark hover:bg-accent/40"
        >
          Sổ từ của em
          <span>{saved ?? 0} từ</span>
        </Link>
      </div>
      <h2 className="mb-3 font-medium">Bộ từ của lớp</h2>
      <SetLinks
        sets={sets}
        studied={studied}
        empty="Lớp chưa có bộ từ nào."
        hrefOf={(id) => `/student/vocabulary/${id}`}
      />
      <h2 className="mb-3 mt-8 font-medium">Bộ từ của em</h2>
      <details className="mb-3 rounded-2xl border border-accent-dark/20 px-4 py-3">
        <summary className="cursor-pointer font-medium text-accent-dark">
          Tạo bộ từ
        </summary>
        <div className="mt-4">
          <WordImages userId={userId} words={noWords}>
            <OwnSetForm classId={studentClass.id} />
          </WordImages>
        </div>
      </details>
      <SetLinks
        sets={ownSets}
        empty="Em tự tạo bộ từ, hoặc lưu từ khi làm bài đọc, bài nghe thì web tự xếp vào bộ mang tên bài đó."
        hrefOf={(id) => `/student/vocabulary/mine/${id}${query}`}
      />
    </PageShell>
  );
}

function SetLinks({
  sets,
  studied,
  empty,
  hrefOf,
}: {
  sets: (VocabSetSummary & { due_at?: string | null })[] | null;
  studied?: Map<string, VocabProgress>;
  empty: string;
  hrefOf: (id: string) => string;
}) {
  if (!sets) {
    return (
      <p className="text-sm text-red-600">
        Không tải được từ vựng, em tải lại trang nhé.
      </p>
    );
  }
  if (sets.length === 0) {
    return <p className="text-sm text-foreground/70">{empty}</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {sets.map(({ id, title, word_count, due_at }) => (
        <li key={id}>
          <Link
            href={hrefOf(id)}
            className="flex h-full items-center justify-between gap-3 rounded-2xl bg-background px-5 py-4 font-medium text-accent-dark hover:bg-accent/40"
          >
            <span className="min-w-0 break-words">
              {title}
              {due_at && <DueDate dueAt={due_at} />}
            </span>
            <span className="shrink-0 text-right text-sm font-normal">
              {studied?.has(id)
                ? `Đã học ${studied.get(id)!.studied}/${studied.get(id)!.total}`
                : `${word_count} từ`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
