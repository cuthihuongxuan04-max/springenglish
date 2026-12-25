import Link from "next/link";
import PageShell from "@/components/page-shell";
import UnitReview from "@/components/unit-review";
import { requireStudentClass } from "@/lib/auth";
import type { UnitItem } from "@/lib/units";

export default async function StudentMistakesPage({
  searchParams,
}: PageProps<"/student/units/mistakes">) {
  const { supabase, studentClass } = await requireStudentClass(
    (await searchParams).class,
    "units",
  );
  const { data, error } = await supabase.rpc("my_unit_mistakes", {
    p_class_id: studentClass.id,
  });
  const items = data as UnitItem[] | null;

  return (
    <PageShell
      role="student"
      title="Ôn lại câu sai"
      back={`/student/units?class=${studentClass.id}`}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      {error || !items ? (
        <p className="text-sm text-red-600">
          Không tải được câu hỏi, em tải lại trang nhé.
        </p>
      ) : (
        <UnitReview items={items} />
      )}
      <Link
        href={{
          pathname: "/student/units",
          query: { class: studentClass.id },
        }}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về trang chọn Unit
      </Link>
    </PageShell>
  );
}
