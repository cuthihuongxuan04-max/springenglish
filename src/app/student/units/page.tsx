import Link from "next/link";
import PageShell from "@/components/page-shell";
import UnitBrowser from "@/components/unit-browser";
import { requireStudentClass } from "@/lib/auth";
import { RankingAside } from "@/components/class-ranking";
import { UnitStats } from "@/components/unit-summary";
import { loadUnitBank, summarizeUnits } from "@/lib/unit-bank";
import { describeResult } from "@/lib/units";

export default async function StudentUnitsPage({
  searchParams,
}: PageProps<"/student/units">) {
  const params = await searchParams;
  const { supabase, userId, studentClass } = await requireStudentClass(
    params.class,
    "units",
  );
  // Đang ở trang chọn Unit, chưa vào Unit hay chuyên đề nào
  const isHome = !params.unit && !params.topic;
  const [bank, { data: member }, { data: mistakes }] = await Promise.all([
    loadUnitBank(supabase, studentClass),
    supabase
      .from("class_members")
      .select("joined_at")
      .eq("class_id", studentClass.id)
      .eq("student_id", userId)
      .maybeSingle(),
    supabase.rpc("count_unit_mistakes", { p_class_id: studentClass.id }),
  ]);

  return (
    <PageShell
      role="student"
      title="Học theo Unit"
      back={isHome ? "/student" : `/student/units?class=${studentClass.id}`}
      subtitle={studentClass.name}
      studentClass={studentClass}
      aside={
        isHome && (
          <RankingAside
            supabase={supabase}
            board="units"
            classId={studentClass.id}
            path="/student/units"
            period={params.rank}
          />
        )
      }
    >
      {bank ? (
        <UnitBrowser
          path="/student/units"
          classId={studentClass.id}
          params={params}
          {...bank}
          describe={({ due_at, unit_results: [result] }) =>
            describeResult(due_at, result)
          }
          summary={
            member && (
              <>
                <UnitStats
                  summary={summarizeUnits(bank, userId, member.joined_at)}
                />
                {Number(mistakes) > 0 && (
                  <Link
                    href={{
                      pathname: "/student/units/mistakes",
                      query: { class: studentClass.id },
                    }}
                    className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-accent-dark px-5 py-3 font-medium text-white"
                  >
                    Ôn lại câu sai
                    <span>{Number(mistakes)} câu</span>
                  </Link>
                )}
              </>
            )
          }
        />
      ) : (
        <p className="text-sm text-red-600">
          Không tải được bài, em tải lại trang nhé.
        </p>
      )}
    </PageShell>
  );
}
