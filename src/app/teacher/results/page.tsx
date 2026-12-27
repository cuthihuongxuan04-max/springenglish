import Link from "next/link";
import ActionForm from "@/components/action-form";
import ClassNav from "@/components/class-nav";
import ExcelButton from "@/components/excel-button";
import PageShell from "@/components/page-shell";
import UnitHardQuestions from "@/components/unit-hard-questions";
import UnitClassSummary from "@/components/unit-summary";
import { requireTeacherClass } from "@/lib/auth";
import { resultSheets, unitResultSheets } from "@/lib/class-excel";
import { formatDate } from "@/lib/dates";
import {
  classStats,
  completionPercent,
  formatScore,
  listTitles,
  loadClassData,
  SESSIONS_PER_REPORT,
  studentProgress,
} from "@/lib/progress";
import { sortByScores } from "@/lib/rank";
import { loadUnitBank, summarizeUnits } from "@/lib/unit-bank";
import { deleteMiniTest } from "./actions";

type Member = {
  student_id: string;
  joined_at: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

export default async function TeacherResultsPage({
  searchParams,
}: PageProps<"/teacher/results">) {
  const params = await searchParams;
  const { supabase, role, classRow } = await requireTeacherClass(params.class);

  const [{ data: members }, data, bank] = await Promise.all([
    supabase
      .from("class_members")
      .select("student_id, joined_at, profiles(full_name, email)")
      .eq("class_id", classRow.id)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    classRow.grade ? null : loadClassData(supabase, classRow.id),
    loadUnitBank(supabase, classRow),
  ]);

  // Xếp theo điểm BTVN, bằng nhau thì so điểm mini test
  const ranked =
    data && members
      ? sortByScores(
          members.map((member) => ({
            member,
            progress: studentProgress(
              data,
              member.student_id,
              member.profiles?.full_name,
            ),
          })),
          ({ progress: { overall } }) => [
            overall.homeworkAverage,
            overall.testAverage,
          ],
        )
      : [];

  const nameOf = ({ profiles }: Member) =>
    profiles?.full_name ?? profiles?.email ?? "";
  const unitStudents =
    members && bank
      ? members.map((member) => ({
          id: member.student_id,
          name: nameOf(member),
          summary: summarizeUnits(bank, member.student_id, member.joined_at),
        }))
      : [];
  const fileName = `Bảng điểm ${classRow.name}`;

  const overall = classStats(ranked.map(({ progress }) => progress));
  const percent = completionPercent(overall);
  const score = (value: number | null) =>
    value === null ? "–" : formatScore(value);
  const tiles = [
    {
      label: "Hoàn thành BTVN",
      value: percent === null ? "–" : `${percent}%`,
      note: `${overall.homeworkSubmitted}/${overall.homeworkTotal} lượt nộp bài`,
    },
    {
      label: "Điểm BTVN trung bình",
      value: score(overall.homeworkAverage),
      note: "thang 10",
    },
    {
      label: "Điểm mini test trung bình",
      value: score(overall.testAverage),
      note: "thang 10",
    },
  ];

  return (
    <PageShell
      role={role}
      title={classRow.name}
      back={`/teacher/classes/${classRow.id}`}
    >
      <ClassNav
        role={role}
        classId={classRow.id}
        grade={classRow.grade}
        current="/teacher/results"
      />

      {members && bank ? (
        <>
          <UnitClassSummary bank={bank} students={unitStudents} />
          {members.length > 0 && (
            <div className="mt-4">
              <ExcelButton
                fileName={fileName}
                sheets={unitResultSheets(unitStudents, bank)}
              />
            </div>
          )}
          <h2 className="mb-3 mt-8 font-medium">Câu cả lớp hay sai</h2>
          <UnitHardQuestions supabase={supabase} classId={classRow.id} />
        </>
      ) : !members || !data ? (
        <p className="text-sm text-red-600">
          Không tải được kết quả, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          {members.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-3 font-medium">Cả lớp</h2>
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
                {tiles.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl bg-background px-4 py-3"
                  >
                    <dt className="text-sm text-foreground/70">{item.label}</dt>
                    <dd>
                      <span className="block text-2xl font-semibold text-accent-dark">
                        {item.value}
                      </span>
                      <span className="text-sm text-foreground/70">
                        {item.note}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-sm text-foreground/70">
                Chỉ tính các bài đã hết hạn hoặc đã nộp, nộp muộn vẫn tính là đã
                nộp.
              </p>
            </section>
          )}
          <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-medium">Học sinh ({members.length})</h2>
            {members.length > 0 && (
              <ExcelButton
                fileName={fileName}
                sheets={resultSheets(
                  ranked.map(({ member, progress }) => ({
                    name: nameOf(member),
                    progress,
                  })),
                  data,
                )}
              />
            )}
          </div>
          <p className="mb-3 text-sm text-foreground/70">
            Cứ đủ {SESSIONS_PER_REPORT} buổi điểm danh (tính cả buổi vắng), web
            tự làm báo cáo cho từng em.
          </p>
          {members.length === 0 && (
            <p className="text-sm text-foreground/70">
              Lớp này chưa có học sinh nào.
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {ranked.map(({ member, progress }) => {
              const { overall, reports } = progress;
              return (
                <li key={member.student_id}>
                  <Link
                    href={`/teacher/results/${member.student_id}?class=${classRow.id}`}
                    className="block rounded-2xl border border-accent-dark/20 px-4 py-3 hover:bg-accent-dark/5"
                  >
                    <span className="block break-words font-medium">
                      {member.profiles?.full_name ?? member.profiles?.email}
                    </span>
                    <span className="block text-sm text-foreground/70">
                      Nộp {overall.homeworkSubmitted}/{overall.homeworkTotal}{" "}
                      bài
                      {completionPercent(overall) !== null &&
                        ` (${completionPercent(overall)}%)`}
                      {overall.homeworkAverage !== null &&
                        `, BTVN ${formatScore(overall.homeworkAverage)}`}
                      {overall.testAverage !== null &&
                        `, mini test ${formatScore(overall.testAverage)}`}
                    </span>
                    {overall.missingTitles.length > 0 && (
                      <span className="block break-words text-sm text-red-600">
                        Còn thiếu: {listTitles(overall.missingTitles)}
                      </span>
                    )}
                    <span className="text-sm text-accent-dark">
                      {reports.length > 0
                        ? `Đã có ${reports.length} báo cáo, còn ${progress.sessionsToNextReport} buổi tới báo cáo tiếp theo`
                        : `Đã học ${progress.sessionCount}/${SESSIONS_PER_REPORT} buổi để có báo cáo đầu tiên`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-medium">Mini test ({data.tests.length})</h2>
            {members.length > 0 && (
              <Link
                href={`/teacher/results/test?class=${classRow.id}`}
                className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
              >
                Nhập điểm mini test
              </Link>
            )}
          </div>
          <ul className="flex flex-col divide-y divide-accent-dark/10 text-sm">
            {[...data.tests].reverse().map((test) => (
              <li
                key={test.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3"
              >
                <Link
                  href={`/teacher/results/test?class=${classRow.id}&id=${test.id}`}
                  className="min-w-0 break-words"
                >
                  <span className="block font-medium text-accent-dark">
                    {test.title}
                  </span>
                  <span className="text-foreground/70">
                    {formatDate(test.held_on)}, {test.mini_test_scores.length}{" "}
                    học sinh có điểm
                  </span>
                </Link>
                <ActionForm
                  action={deleteMiniTest}
                  buttonLabel="Xóa"
                  confirmMessage={`Xóa "${test.title}" và toàn bộ điểm của bài này? Không khôi phục lại được.`}
                  quiet
                >
                  <input type="hidden" name="testId" value={test.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        </>
      )}
    </PageShell>
  );
}
