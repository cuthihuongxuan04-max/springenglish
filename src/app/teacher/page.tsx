import Link from "next/link";
import { Suspense } from "react";
import ActionForm from "@/components/action-form";
import BackupData from "@/components/backup-data";
import ConfirmButton from "@/components/confirm-button";
import Field, { inputClass } from "@/components/field";
import GradeSelect from "@/components/grade-select";
import InstallApp from "@/components/install-app";
import PageShell from "@/components/page-shell";
import SingleFieldForm from "@/components/single-field-form";
import StorageUsage, { loadStorageUsed } from "@/components/storage-usage";
import WorkCard from "@/components/work-card";
import { requireArea } from "@/lib/auth";
import { canAutoBackUp } from "@/lib/auto-backup";
import { timeAgo } from "@/lib/dates";
import { formatDateTime } from "@/lib/homework";
import { countWaiting, loadWaiting } from "@/lib/waiting";
import {
  createClass,
  joinAsAssistant,
  purgeClass,
  restoreClass,
} from "./actions";

type DeletedClass = {
  id: string;
  name: string;
  deleted_at: string;
  students: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Web tự gửi mỗi tuần, chỉ nhắc khi đã quá hạn vài ngày. Không đọc được ngày thì không hiện.
async function loadBackup(
  supabase: Awaited<ReturnType<typeof requireArea>>["supabase"],
  userId: string,
) {
  const { data } = await supabase
    .from("profiles")
    .select("backed_up_at")
    .eq("id", userId)
    .maybeSingle()
    .overrideTypes<{ backed_up_at: string | null }, { merge: false }>();
  if (!data) return null;
  const last = data.backed_up_at;
  const isAuto = canAutoBackUp();
  return {
    last: last && timeAgo(last),
    isAuto,
    isDue: last
      ? Date.now() - new Date(last).getTime() >= (isAuto ? 10 : 7) * DAY_MS
      : !isAuto,
  };
}

async function WaitingLink({
  waiting,
  classId,
}: {
  waiting: ReturnType<typeof loadWaiting>;
  classId: string;
}) {
  const items = await waiting;
  const count = countWaiting(
    items?.filter((item) => item.classId === classId) ?? [],
  );
  if (count === 0) return null;
  return (
    <Link
      href={`/teacher/waiting?class=${classId}`}
      className="block rounded-full bg-orange-100 px-4 py-2 text-center text-sm font-medium text-orange-800 hover:bg-orange-200"
    >
      {count} bài chờ chấm
    </Link>
  );
}

export default async function TeacherPage() {
  const { supabase, userId, role, displayName } = await requireArea("teacher");

  const [
    { data: classes, error },
    { data: deletedData, error: deletedError },
    backup,
  ] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, code, class_members(count)")
      .order("created_at", { ascending: false }),
    supabase.rpc("deleted_classes"),
    role === "teacher" ? loadBackup(supabase, userId) : null,
  ]);
  // Không chờ ở đây: danh sách lớp hiện ngay, số bài chờ chấm hiện sau
  const waiting = loadWaiting(supabase);
  const used = role === "teacher" ? loadStorageUsed(supabase) : null;
  const deleted = deletedData as DeletedClass[] | null;
  const backupBox = backup && classes && classes.length > 0 && (
    <BackupData {...backup} />
  );

  return (
    <PageShell role={role} title="Lớp của tôi" subtitle={displayName}>
      {used && (
        <Suspense>
          <StorageUsage used={used} place="top" />
        </Suspense>
      )}
      {backup?.isDue && backupBox}
      <div className="flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách lớp, vui lòng tải lại trang.
          </p>
        )}
        {classes?.length === 0 && (
          <p className="text-sm text-foreground/70">
            {role === "teacher"
              ? "Bạn chưa có lớp nào. Nhập tên lớp ở dưới để tạo lớp đầu tiên."
              : "Bạn chưa có lớp nào. Hãy xin mã trợ giảng từ giáo viên."}
          </p>
        )}
        {classes?.map((item) => (
          <WorkCard
            key={item.id}
            href={`/teacher/classes/${item.id}`}
            tools={
              <Suspense>
                <WaitingLink waiting={waiting} classId={item.id} />
              </Suspense>
            }
          >
            <span className="block break-words font-medium">{item.name}</span>
            <span className="block text-sm text-foreground/70">
              {item.class_members[0]?.count ?? 0} học sinh, mã lớp {item.code}
            </span>
          </WorkCard>
        ))}
      </div>

      <div className="mt-8">
        {role === "teacher" ? (
          <ActionForm action={createClass} buttonLabel="Tạo lớp" resetOnSuccess>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Field label="Tạo lớp mới">
                <input
                  name="className"
                  required
                  maxLength={100}
                  autoComplete="off"
                  className={inputClass}
                />
              </Field>
              <GradeSelect />
            </div>
          </ActionForm>
        ) : (
          <SingleFieldForm
            action={joinAsAssistant}
            name="assistantCode"
            label="Vào lớp bằng mã trợ giảng giáo viên gửi"
            buttonLabel="Vào lớp"
            maxLength={20}
            inputClassName="uppercase"
          />
        )}
      </div>

      {deletedError && role === "teacher" && (
        <p className="mt-8 text-sm text-red-600">
          Không tải được mục Lớp đã xóa, vui lòng tải lại trang.
        </p>
      )}
      {deleted && deleted.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-medium text-foreground/70">
            Lớp đã xóa ({deleted.length})
          </summary>
          <ul className="mt-3 flex flex-col divide-y divide-accent-dark/10">
            {deleted.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-medium">{item.name}</span>
                  <span className="block text-sm text-foreground/70">
                    {item.students} học sinh
                  </span>
                  <span className="block text-sm text-foreground/70">
                    Xóa lúc {formatDateTime(item.deleted_at)}
                  </span>
                </span>
                <span className="flex flex-wrap items-start gap-2">
                  <ConfirmButton
                    action={restoreClass.bind(null, item.id)}
                    label="Khôi phục"
                  />
                  <ConfirmButton
                    action={purgeClass.bind(null, item.id)}
                    label="Xóa hẳn"
                    message={`Xóa hẳn lớp "${item.name}"?\n\nMất hết bài, video, điểm, điểm danh và học phí của ${item.students} học sinh trong lớp này. Không khôi phục lại được.`}
                    danger
                  />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!backup?.isDue && backupBox}
      {used && (
        <Suspense>
          <StorageUsage used={used} place="bottom" />
        </Suspense>
      )}
      <InstallApp />
    </PageShell>
  );
}
