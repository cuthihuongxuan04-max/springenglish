import Link from "next/link";
import ClassNav from "@/components/class-nav";
import ConfirmButton from "@/components/confirm-button";
import PageShell from "@/components/page-shell";
import VocabForm from "@/components/vocab-form";
import WordList from "@/components/word-list";
import { requireTeacherClass } from "@/lib/auth";
import type { VocabSet } from "@/lib/vocab";
import { deleteVocabSet } from "./actions";

export default async function TeacherVocabularyPage({
  searchParams,
}: PageProps<"/teacher/vocabulary">) {
  const params = await searchParams;
  const { supabase, role, classRow } = await requireTeacherClass(params.class);
  const { data } = await supabase
    .from("vocab_sets")
    .select("id, title, words")
    .eq("class_id", classRow.id)
    .order("created_at", { ascending: false })
    .overrideTypes<VocabSet[], { merge: false }>();
  const editing = data?.find(({ id }) => id === params.edit);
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
            {data?.map(({ id, title, words }) => (
              <li
                key={id}
                className="flex flex-col gap-3 rounded-2xl border border-accent-dark/20 px-4 py-3"
              >
                <details>
                  <summary className="cursor-pointer break-words font-medium">
                    {title}{" "}
                    <span className="text-sm font-normal text-foreground/70">
                      ({words.length} từ)
                    </span>
                  </summary>
                  <div className="mt-3">
                    <WordList words={words} />
                  </div>
                </details>
                <div className="flex flex-wrap items-start gap-2 text-sm">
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
