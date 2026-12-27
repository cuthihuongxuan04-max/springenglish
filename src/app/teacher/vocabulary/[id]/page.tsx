import { notFound } from "next/navigation";
import DueDate from "@/components/due-date";
import PageShell from "@/components/page-shell";
import { requireArea } from "@/lib/auth";
import type { VocabProgress, VocabSet } from "@/lib/vocab";

type HardWord = { word: string; missed: number; names: string };
type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

// Em nào đã học bộ từ này, và từ nào cả lớp hay quên
export default async function VocabProgressPage({
  params,
}: PageProps<"/teacher/vocabulary/[id]">) {
  const { id } = await params;
  const { supabase, role } = await requireArea("teacher");
  const { data: set } = await supabase
    .from("vocab_sets")
    .select("id, title, words, class_id, due_at, classes(name)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      VocabSet & {
        class_id: string;
        due_at: string | null;
        classes: { name: string };
      },
      { merge: false }
    >();
  if (!set) notFound();

  const [{ data: members }, { data: progress }, { data: hard }] =
    await Promise.all([
      supabase
        .from("class_members")
        .select("student_id, profiles(full_name, email)")
        .eq("class_id", set.class_id)
        .overrideTypes<Member[], { merge: false }>(),
      supabase.rpc("vocab_progress", { p_class_id: set.class_id }),
      supabase.rpc("vocab_hard_words", { p_set_id: id }),
    ]);
  const names = new Map(
    members?.map(({ student_id, profiles }) => [
      student_id,
      profiles?.full_name ?? profiles?.email,
    ]),
  );
  // Em học ít nhất lên trước để giáo viên nhắc
  const rows = ((progress ?? []) as VocabProgress[])
    .filter(({ set_id }) => set_id === id)
    .sort((a, b) => a.studied - b.studied || a.known - b.known);
  const words = (hard ?? []) as HardWord[];
  const meanings = new Map(
    set.words.map(({ word, meaning }) => [word.trim().toLowerCase(), meaning]),
  );

  return (
    <PageShell
      role={role}
      title={set.title}
      back={`/teacher/vocabulary?class=${set.class_id}`}
      subtitle={set.classes.name}
    >
      {set.due_at && (
        <div className="mb-4">
          <DueDate dueAt={set.due_at} />
        </div>
      )}
      {!progress || !members ? (
        <p className="text-sm text-red-600">
          Không tải được, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          <h2 className="mb-3 font-medium">Em nào đã học</h2>
          {rows.length === 0 && (
            <p className="text-sm text-foreground/70">
              Lớp này chưa có học sinh nào.
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {rows.map(({ student_id, studied, known, total }) => {
              const color =
                studied >= total
                  ? "text-accent-dark"
                  : studied > 0
                    ? "text-orange-700"
                    : "text-red-600";
              return (
                <li
                  key={student_id}
                  className="flex flex-wrap items-center justify-between gap-x-4 rounded-2xl border border-accent-dark/20 px-4 py-3"
                >
                  <span className="min-w-0 break-words font-medium">
                    {names.get(student_id)}
                  </span>
                  <span className={`text-sm font-medium ${color}`}>
                    {studied === 0
                      ? "Chưa học"
                      : `Đã học ${studied}/${total} từ, đang nhớ ${known}`}
                  </span>
                </li>
              );
            })}
          </ul>
          <h2 className="mb-3 mt-8 font-medium">Từ cả lớp hay sai</h2>
          {words.length === 0 ? (
            <p className="text-sm text-foreground/70">Chưa có từ nào sai.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-accent-dark/10 text-sm">
              {words.map(({ word, missed, names: who }) => (
                <li key={word} className="py-3">
                  <p className="flex flex-wrap justify-between gap-x-4">
                    <span className="min-w-0 break-words">
                      <b className="text-base">{word}</b> {meanings.get(word)}
                    </span>
                    <span className="font-bold text-red-600">
                      {missed} em sai
                    </span>
                  </p>
                  <details>
                    <summary className="cursor-pointer text-foreground/70">
                      Xem em nào sai
                    </summary>
                    <p className="mt-1 break-words">{who}</p>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </PageShell>
  );
}
