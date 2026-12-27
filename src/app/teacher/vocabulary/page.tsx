import Link from "next/link";
import ClassNav from "@/components/class-nav";
import ConfirmButton from "@/components/confirm-button";
import DueDate from "@/components/due-date";
import PageShell from "@/components/page-shell";
import VocabForm from "@/components/vocab-form";
import WordDetails from "@/components/word-details";
import { requireTeacherClass } from "@/lib/auth";
import type { ClassVocabSet, VocabProgress, VocabSet } from "@/lib/vocab";
import { deleteVocabSet } from "./actions";

function doneCount(progress: VocabProgress[], setId: string) {
  const own = progress.filter(({ set_id }) => set_id === setId);
  const done = own.filter(({ studied, total }) => studied >= total).length;
  return own.length > 0 ? `${done}/${own.length} em học xong` : "Ai đã học";
}

export default async function TeacherVocabularyPage({
  searchParams,
}: PageProps<"/teacher/vocabulary">) {
  const params = await searchParams;
  const { supabase, role, classRow } = await requireTeacherClass(params.class);
  const [{ data }, { data: editing }, { data: progress }] = await Promise.all([
    supabase
      .from("vocab_sets")
      .select("id, title, word_count, due_at")
      .eq("class_id", classRow.id)
      .order("created_at", { ascending: false })
      .overrideTypes<ClassVocabSet[], { merge: false }>(),
    params.edit
      ? supabase
          .from("vocab_sets")
          .select("id, title, words, due_at")
          .eq("class_id", classRow.id)
          .eq("id", String(params.edit))
          .maybeSingle()
          .overrideTypes<
            VocabSet & { due_at: string | null },
            { merge: false }
          >()
      : { data: null },
    supabase.rpc("vocab_progress", { p_class_id: classRow.id }),
  ]);
  const rows = (progress ?? []) as VocabProgress[];
  const listPath = `/teacher/vocabulary?class=${classRow.id}`;

  return (
    <PageShell
      role={role}
      title={classRow.name}
      back={editing ? listPath : `/teacher/classes/${classRow.id}`}
    >
      <ClassNav
        role={role}
        classId={classRow.id}
        grade={classRow.grade}
        current="/teacher/vocabulary"
      />
      {editing ? (
        <VocabForm key={editing.id} classId={classRow.id} set={editing} />
      ) : (
        <>
          <details className="mb-6 rounded-2xl border border-accent-dark/20 px-4 py-3">
            <summary className="cursor-pointer font-medium text-accent-dark">
              Thêm bộ từ
            </summary>
            <div className="mt-4">
              <VocabForm key="new" classId={classRow.id} />
            </div>
          </details>
          {!data && (
            <p className="text-sm text-red-600">
              Không tải được từ vựng, vui lòng tải lại trang.
            </p>
          )}
          {data?.length === 0 && (
            <p className="text-sm text-foreground/70">Lớp chưa có bộ từ nào.</p>
          )}
          <ul className="flex flex-col gap-3">
            {data?.map(({ id, title, word_count, due_at }) => (
              <li
                key={id}
                className="flex flex-col gap-3 rounded-2xl border border-accent-dark/20 px-4 py-3"
              >
                <WordDetails label={`${title} (${word_count} từ)`} setId={id} />
                {due_at && <DueDate dueAt={due_at} />}
                <div className="flex flex-wrap items-start gap-2 text-sm">
                  <Link
                    href={`/teacher/vocabulary/${id}`}
                    className="rounded-full bg-background px-4 py-2 font-medium text-accent-dark hover:bg-accent/40"
                  >
                    {doneCount(rows, id)}
                  </Link>
                  <Link
                    href={`${listPath}&edit=${id}`}
                    className="rounded-full border border-accent-dark/30 px-4 py-2 font-medium text-accent-dark hover:bg-accent-dark/5"
                  >
                    Sửa
                  </Link>
                  <ConfirmButton
                    action={deleteVocabSet.bind(null, id)}
                    label="Xóa"
                    message={`Xóa bộ từ "${title}"? Không khôi phục lại được.`}
                    danger
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </PageShell>
  );
}
