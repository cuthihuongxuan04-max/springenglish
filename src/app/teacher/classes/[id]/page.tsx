import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import GradeSelect from "@/components/grade-select";
import ClassNav from "@/components/class-nav";
import ConfirmButton from "@/components/confirm-button";
import PageShell from "@/components/page-shell";
import RemoveStudent from "@/components/remove-student";
import { requireArea } from "@/lib/auth";
import {
  classStats,
  completionPercent,
  formatScore,
  loadClassData,
  studentProgress,
} from "@/lib/progress";
import { loadUnitBank } from "@/lib/unit-bank";
import {
  deleteClass,
  removeAssistant,
  renameClass,
  setClassGrade,
} from "../../actions";

type Assistant = {
  assistant_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

type Member = {
  student_id: string;
  joined_at: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

const nameOf = ({ profiles }: Member) =>
  profiles?.full_name ?? profiles?.email ?? "học sinh này";

function score(value: number | null | undefined) {
  return value === null || value === undefined ? "–" : formatScore(value);
}

function percent(stats: Parameters<typeof completionPercent>[0] | undefined) {
  const value = stats ? completionPercent(stats) : null;
  return value === null ? "–" : `${value}%`;
}

export default async function ClassPage({
  params,
}: PageProps<"/teacher/classes/[id]">) {
  const { id } = await params;
  const { supabase, role } = await requireArea("teacher");

  const { data: classRow } = await supabase
    .from("classes")
    .select("name, code, grade, teacher_id")
    .eq("id", id)
    .maybeSingle();

  if (!classRow) {
    notFound();
  }

  const [{ data: members, error }, data, bank] = await Promise.all([
    supabase
      .from("class_members")
      .select("student_id, joined_at, profiles(full_name, email)")
      .eq("class_id", id)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    classRow.grade ? null : loadClassData(supabase, id),
    loadUnitBank(supabase, classRow),
  ]);
  const progress = new Map(
    data &&
      members?.map((member) => [
        member.student_id,
        studentProgress(data, member.student_id, member.profiles?.full_name),
      ]),
  );
  const overall = classStats([...progress.values()]);

  const isTeacher = role === "teacher";
  const [
    { data: assistantCode },
    { data: assistants, error: assistantsError },
  ] = isTeacher
    ? await Promise.all([
        supabase
          .from("class_assistant_codes")
          .select("code")
          .eq("class_id", id)
          .maybeSingle(),
        supabase
          .from("class_assistants")
          .select("assistant_id, profiles(full_name, email)")
          .eq("class_id", id)
          .order("joined_at")
          .overrideTypes<Assistant[], { merge: false }>(),
      ])
    : [{ data: null }, { data: null, error: null }];

  return (
    <PageShell role={role} title={classRow.name} back="/teacher">
      <ClassNav
        role={role}
        classId={id}
        grade={classRow.grade}
        current="/teacher/classes"
      />
      <p className="mb-6 text-sm text-foreground/70">
        Gửi mã này cho học sinh để tham gia lớp:{" "}
        <span className="rounded-lg bg-background px-3 py-1 text-base text-accent-dark">
          {classRow.code}
        </span>
      </p>

      {error ? (
        <p className="text-sm text-red-600">
          Không tải được danh sách học sinh, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          {!data && !bank && (
            <p className="mb-6 text-sm text-red-600">
              Không tải được thống kê, vui lòng tải lại trang.
            </p>
          )}
          <h2 className="mb-1 font-medium">
            Danh sách học sinh ({members.length})
          </h2>
          {members.length === 0 ? (
            <p className="text-sm text-foreground/70">
              Chưa có học sinh nào tham gia lớp.
            </p>
          ) : classRow.grade ? (
            <ul className="flex flex-col divide-y divide-accent-dark/10 text-sm">
              {members.map((member) => (
                <li
                  key={member.student_id}
                  className="flex items-start justify-between gap-4 py-3"
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block font-medium">
                      {member.profiles?.full_name ?? member.profiles?.email}
                    </span>
                    {member.profiles?.full_name && (
                      <span className="text-foreground/70">
                        {member.profiles.email}
                      </span>
                    )}
                    {isTeacher && (
                      <RemoveStudent
                        classId={id}
                        studentId={member.student_id}
                        name={nameOf(member)}
                      />
                    )}
                  </span>
                  {bank && (
                    <span className="shrink-0 text-accent-dark">
                      Đã làm{" "}
                      {
                        bank.exercises.filter((exercise) =>
                          exercise.unit_results.some(
                            (item) => item.student_id === member.student_id,
                          ),
                        ).length
                      }
                      /{bank.exercises.length} bài
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="mb-3 text-sm text-foreground/70">
                Bấm vào tên để xem kết quả chi tiết. Tỉ lệ hoàn thành tính các
                bài đã hết hạn hoặc đã nộp, nộp muộn vẫn tính là đã nộp.
              </p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-accent-dark/20 text-foreground/70">
                    <th className="py-2 pr-2 text-left font-medium">
                      Học sinh
                    </th>
                    <th className="px-2 py-2 text-right font-medium">
                      Hoàn thành BTVN
                    </th>
                    <th className="px-2 py-2 text-right font-medium">
                      Điểm BTVN
                    </th>
                    <th className="py-2 pl-2 text-right font-medium">
                      Mini test
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-accent-dark/10">
                  {members.map((member) => {
                    const stats = progress.get(member.student_id)?.overall;
                    return (
                      <tr key={member.student_id} className="align-top">
                        <td className="py-3 pr-2 [overflow-wrap:anywhere]">
                          <Link
                            href={`/teacher/results/${member.student_id}?class=${id}`}
                            className="font-medium text-accent-dark"
                          >
                            {member.profiles?.full_name ??
                              member.profiles?.email}
                          </Link>
                          {member.profiles?.full_name && (
                            <span className="block text-foreground/70">
                              {member.profiles.email}
                            </span>
                          )}
                          <span className="block text-foreground/70">
                            Tham gia{" "}
                            {new Date(member.joined_at).toLocaleDateString(
                              "vi-VN",
                              { timeZone: "Asia/Ho_Chi_Minh" },
                            )}
                          </span>
                          {isTeacher && (
                            <RemoveStudent
                              classId={id}
                              studentId={member.student_id}
                              name={nameOf(member)}
                            />
                          )}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums">
                          <span className="block font-medium">
                            {percent(stats)}
                          </span>
                          {stats && stats.homeworkTotal > 0 && (
                            <span className="text-foreground/70">
                              {stats.homeworkSubmitted}/{stats.homeworkTotal}{" "}
                              bài
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-3 text-right font-medium tabular-nums">
                          {score(stats?.homeworkAverage)}
                        </td>
                        <td className="py-3 pl-2 text-right font-medium tabular-nums">
                          {score(stats?.testAverage)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
          {data && members.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 font-medium">Thống kê cả lớp</h2>
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
                {[
                  {
                    label: "Hoàn thành BTVN",
                    value: percent(overall),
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
                ].map((item) => (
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
            </section>
          )}
        </>
      )}

      {isTeacher && (
        <section className="mt-8">
          <h2 className="mb-2 font-medium">Trợ giảng</h2>
          <p className="mb-3 text-sm text-foreground/70">
            Mã trợ giảng (chỉ gửi riêng cho trợ giảng, không gửi vào nhóm lớp):{" "}
            <span className="rounded-lg bg-background px-3 py-1 text-base text-accent-dark">
              {assistantCode?.code}
            </span>
          </p>
          {assistantsError && (
            <p className="text-sm text-red-600">
              Không tải được danh sách trợ giảng, vui lòng tải lại trang.
            </p>
          )}
          {assistants?.length === 0 && (
            <p className="text-sm text-foreground/70">Chưa có trợ giảng nào.</p>
          )}
          <ul className="flex flex-col divide-y divide-accent-dark/10">
            {assistants?.map((assistant) => (
              <li
                key={assistant.assistant_id}
                className="flex flex-wrap items-start justify-between gap-4 py-3 text-sm"
              >
                <span className="min-w-0 break-words">
                  <span className="block font-medium">
                    {assistant.profiles?.full_name}
                  </span>
                  <span className="text-foreground/70">
                    {assistant.profiles?.email}
                  </span>
                </span>
                <ActionForm
                  action={removeAssistant}
                  buttonLabel="Xóa khỏi lớp"
                  quiet
                  confirmMessage="Xóa trợ giảng này khỏi lớp? Mã trợ giảng của lớp cũng sẽ đổi."
                >
                  <input type="hidden" name="classId" value={id} />
                  <input
                    type="hidden"
                    name="assistantId"
                    value={assistant.assistant_id}
                  />
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isTeacher && (
        <section className="mt-8 flex flex-col gap-6">
          <ActionForm action={renameClass} buttonLabel="Đổi tên lớp" quiet>
            <input type="hidden" name="classId" value={id} />
            <Field label="Tên lớp">
              <input
                key={classRow.name}
                name="className"
                defaultValue={classRow.name}
                required
                maxLength={100}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
          </ActionForm>
          <ActionForm action={setClassGrade} buttonLabel="Đổi loại lớp" quiet>
            <input type="hidden" name="classId" value={id} />
            <GradeSelect key={classRow.grade} grade={classRow.grade} />
          </ActionForm>
        </section>
      )}

      {isTeacher && (
        <section className="mt-8 border-t border-accent-dark/10 pt-6">
          <h2 className="mb-1 font-medium">Xóa lớp</h2>
          <p className="mb-3 text-sm text-foreground/70">
            Dùng khi lớp giải tán hoặc tạo nhầm. Lớp chuyển vào mục Lớp đã xóa,
            bạn khôi phục lại được.
          </p>
          <ConfirmButton
            action={deleteClass.bind(null, id)}
            label="Xóa lớp"
            message={`Xóa lớp "${classRow.name}"?\n\nHọc sinh và trợ giảng sẽ không vào được lớp này nữa. Bài, điểm, điểm danh và học phí vẫn được giữ trong mục Lớp đã xóa.`}
            danger
            href="/teacher"
          />
        </section>
      )}
    </PageShell>
  );
}
