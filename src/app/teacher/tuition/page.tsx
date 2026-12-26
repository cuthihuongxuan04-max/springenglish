import Link from "next/link";
import { redirect } from "next/navigation";
import ActionForm from "@/components/action-form";
import ClassTabs from "@/components/class-tabs";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import { requireArea } from "@/lib/auth";
import { formatMonth, isMonth, shiftMonth, todayInVietnam } from "@/lib/dates";
import { money } from "@/lib/parents";
import {
  recordPayment,
  removePayment,
  setBilling,
  setClassFee,
} from "./actions";
import SessionBilling from "./session-billing";

type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

type Session = {
  attendance: { student_id: string; present: boolean; excused: boolean }[];
};

export default async function TuitionPage({
  searchParams,
}: PageProps<"/teacher/tuition">) {
  const params = await searchParams;
  const { supabase, role, userId, displayName } = await requireArea("teacher");
  if (role !== "teacher") {
    redirect("/teacher");
  }

  const { data: classes, error: classesError } = await supabase
    .from("classes")
    .select("id, name, billing")
    // Lớp THCS không điểm danh và không thu học phí
    .is("grade", null)
    .order("created_at", { ascending: false });
  const selected =
    classes?.find((item) => item.id === params.class) ?? classes?.[0];

  if (!selected) {
    return (
      <PageShell
        role={role}
        title="Học phí"
        subtitle={displayName}
        back="/teacher"
      >
        <p className="text-sm text-foreground/70">
          {classesError
            ? "Không tải được danh sách lớp, vui lòng tải lại trang."
            : "Bạn chưa có lớp IELTS hoặc lớp khác. Lớp 9 không cần mục này."}
        </p>
      </PageShell>
    );
  }

  const month = isMonth(params.month)
    ? params.month
    : todayInVietnam().slice(0, 7);
  const nextMonth = shiftMonth(month, 1);

  const [members, sessions, fee, payments] = await Promise.all([
    supabase
      .from("class_members")
      .select("student_id, profiles(full_name, email)")
      .eq("class_id", selected.id)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    supabase
      .from("class_sessions")
      .select("attendance(student_id, present, excused)")
      .eq("class_id", selected.id)
      .gte("held_on", `${month}-01`)
      .lt("held_on", `${nextMonth}-01`)
      .overrideTypes<Session[], { merge: false }>(),
    supabase
      .from("class_fees")
      .select("price_per_session")
      .eq("class_id", selected.id)
      .lte("from_month", `${month}-01`)
      .order("from_month", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("tuition_payments")
      .select("student_id, amount, paid_at")
      .eq("class_id", selected.id)
      .eq("month", `${month}-01`),
  ]);
  const failed = members.error || sessions.error || fee.error || payments.error;

  const price: number | undefined = fee.data?.price_per_session;
  const records = sessions.data?.flatMap((item) => item.attendance) ?? [];
  const rows = (members.data ?? []).map((member) => {
    const own = records.filter((r) => r.student_id === member.student_id);
    const payment = payments.data?.find(
      (item) => item.student_id === member.student_id,
    );
    // Vắng có phép thì không tính tiền
    const charged = own.filter((r) => !r.excused).length;
    return {
      id: member.student_id,
      name: member.profiles?.full_name ?? member.profiles?.email,
      charged,
      excused: own.length - charged,
      absent: own.filter((r) => !r.present && !r.excused).length,
      due: charged * (price ?? 0),
      paid: payment?.amount ?? 0,
      paidAt: payment?.paid_at,
    };
  });
  const totalDue = rows.reduce((sum, row) => sum + row.due, 0);
  const totalPaid = rows.reduce((sum, row) => sum + row.paid, 0);
  const totalOwed = rows.reduce(
    (sum, row) => sum + Math.max(0, row.due - row.paid),
    0,
  );

  const monthHref = (value: string) => ({
    pathname: "/teacher/tuition",
    query: { class: selected.id, month: value },
  });

  const bySessions = selected.billing === "sessions";

  return (
    <PageShell
      role={role}
      title="Học phí"
      subtitle={displayName}
      back="/teacher"
    >
      <ClassTabs
        classes={classes!}
        selectedId={selected.id}
        path="/teacher/tuition"
        query={{ month }}
      />

      <div className="mb-6">
        <ActionForm
          key={`${selected.id}-${selected.billing}`}
          action={setBilling}
          buttonLabel="Lưu cách thu"
          quiet
        >
          <input type="hidden" name="classId" value={selected.id} />
          <Field label="Cách thu học phí của lớp này">
            <select
              name="billing"
              defaultValue={selected.billing}
              className={inputClass}
            >
              <option value="month">Theo tháng</option>
              <option value="sessions">
                Sau mỗi 10 buổi, kèm tin nhắn cho phụ huynh
              </option>
            </select>
          </Field>
        </ActionForm>
      </div>

      <div className="mb-6 flex items-center justify-between gap-2 text-sm">
        <Link
          href={monthHref(shiftMonth(month, -1))}
          className="font-medium text-accent-dark"
        >
          ← Trước
        </Link>
        <h2 className="text-base font-medium">Tháng {formatMonth(month)}</h2>
        <Link
          href={monthHref(nextMonth)}
          className="font-medium text-accent-dark"
        >
          Sau →
        </Link>
      </div>

      {failed ? (
        <p className="text-sm text-red-600">
          Không tải được học phí, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          <ActionForm
            key={`${selected.id}-${month}`}
            action={setClassFee}
            buttonLabel="Lưu giá"
          >
            <input type="hidden" name="classId" value={selected.id} />
            <input type="hidden" name="month" value={month} />
            <Field
              label={`Giá mỗi buổi (đồng), áp dụng từ tháng ${formatMonth(month)} trở đi`}
            >
              <input
                type="number"
                name="price"
                required
                min={0}
                max={10000000}
                step={1}
                inputMode="numeric"
                placeholder="150000"
                defaultValue={price}
                className={inputClass}
              />
            </Field>
          </ActionForm>

          {bySessions && (
            <SessionBilling
              key={selected.id}
              supabase={supabase}
              teacherId={userId}
              classId={selected.id}
              className={selected.name}
            />
          )}
          {bySessions ? null : price === undefined ? (
            <p className="text-sm text-foreground/70">
              Nhập giá mỗi buổi để web tính học phí.
            </p>
          ) : (
            <dl className="my-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                ["Phải thu", totalDue],
                ["Đã thu", totalPaid],
                ["Còn thiếu", totalOwed],
              ].map(([label, amount]) => (
                <div key={label} className="rounded-xl bg-background px-4 py-3">
                  <dt className="text-sm text-foreground/70">{label}</dt>
                  <dd className="text-lg font-medium">
                    {money(Number(amount))}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {!bySessions && rows.length === 0 && (
            <p className="text-sm text-foreground/70">
              Lớp này chưa có học sinh nào.
            </p>
          )}
          <ul className="flex flex-col divide-y divide-accent-dark/10">
            {(bySessions ? [] : rows).map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4"
              >
                <div className="min-w-0 text-sm">
                  <p className="break-words text-base font-medium">
                    {row.name}
                  </p>
                  <p className="text-foreground/70">
                    {row.charged} buổi
                    {row.absent > 0 && ` (vắng không phép ${row.absent})`}
                    {price !== undefined &&
                      ` × ${money(price)} = ${money(row.due)}`}
                  </p>
                  {row.excused > 0 && (
                    <p className="text-foreground/70">
                      Vắng có phép {row.excused} buổi, không tính tiền
                    </p>
                  )}
                  {row.paidAt && (
                    <p className="text-accent-dark">
                      Đã đóng {money(row.paid)} ngày{" "}
                      {new Date(row.paidAt).toLocaleDateString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </p>
                  )}
                  {price !== undefined && row.due > row.paid && (
                    <p className="text-red-600">
                      Còn thiếu {money(row.due - row.paid)}
                    </p>
                  )}
                  {price !== undefined && row.paid > row.due && (
                    <p>Đóng dư {money(row.paid - row.due)}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.due > row.paid && (
                    <ActionForm action={recordPayment} buttonLabel="Đã đóng đủ">
                      <input type="hidden" name="classId" value={selected.id} />
                      <input type="hidden" name="studentId" value={row.id} />
                      <input type="hidden" name="month" value={month} />
                      <input type="hidden" name="amount" value={row.due} />
                    </ActionForm>
                  )}
                  {row.paidAt && (
                    <ActionForm
                      action={removePayment}
                      buttonLabel="Bỏ đánh dấu"
                      confirmMessage={`Bỏ đánh dấu đã đóng ${money(row.paid)} của ${row.name}?`}
                      quiet
                    >
                      <input type="hidden" name="classId" value={selected.id} />
                      <input type="hidden" name="studentId" value={row.id} />
                      <input type="hidden" name="month" value={month} />
                    </ActionForm>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </PageShell>
  );
}
