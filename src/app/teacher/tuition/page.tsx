import Link from "next/link";
import { redirect } from "next/navigation";
import ActionForm from "@/components/action-form";
import ClassNav from "@/components/class-nav";
import ExcelButton from "@/components/excel-button";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import { requireTeacherClass } from "@/lib/auth";
import { formatMonth, isMonth, shiftMonth, todayInVietnam } from "@/lib/dates";
import { money } from "@/lib/parents";
import {
  recordPayment,
  removePayment,
  setBilling,
  setClassFee,
} from "./actions";
import SessionBilling from "./session-billing";
import TuitionSettings from "./tuition-settings";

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
  const {
    supabase,
    role,
    userId,
    classRow: selected,
  } = await requireTeacherClass(params.class, "lessons");
  if (role !== "teacher") {
    redirect(`/teacher/classes/${selected.id}`);
  }

  const month = isMonth(params.month)
    ? params.month
    : todayInVietnam().slice(0, 7);
  const nextMonth = shiftMonth(month, 1);

  const [classInfo, members, sessions, fee, payments] = await Promise.all([
    supabase.from("classes").select("billing").eq("id", selected.id).single(),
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
  const failed =
    classInfo.error ||
    members.error ||
    sessions.error ||
    fee.error ||
    payments.error;
  const billing = classInfo.data?.billing;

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

  const bySessions = billing === "sessions";

  const monthNav = (
    <div className="mb-6 flex items-center justify-between gap-2 text-sm">
      <Link
        href={monthHref(shiftMonth(month, -1))}
        scroll={false}
        className="font-medium text-accent-dark"
      >
        ← Trước
      </Link>
      <h2 className="text-base font-medium">Tháng {formatMonth(month)}</h2>
      <Link
        href={monthHref(nextMonth)}
        scroll={false}
        className="font-medium text-accent-dark"
      >
        Sau →
      </Link>
    </div>
  );
  // Cài một lần là xong nên nằm dưới, gập lại. Thiếu giá thì mở sẵn.
  const openSettings = price === undefined;
  const settings = (
    <>
      {billing && (
        <div>
          <ActionForm
            key={`${selected.id}-${billing}`}
            action={setBilling}
            buttonLabel="Lưu cách thu"
            quiet
          >
            <input type="hidden" name="classId" value={selected.id} />
            <Field label="Cách thu học phí của lớp này">
              <select
                name="billing"
                defaultValue={billing}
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
      )}
      <div>
        {bySessions && monthNav}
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
      </div>
    </>
  );

  // "2026-12" thành "12-2026", tên file không được có dấu /
  const monthName = month.split("-").reverse().join("-");
  return (
    <PageShell
      role={role}
      title={selected.name}
      back={`/teacher/classes/${selected.id}`}
    >
      <ClassNav
        role={role}
        classId={selected.id}
        grade={selected.grade}
        current="/teacher/tuition"
      />

      {failed ? (
        <p className="text-sm text-red-600">
          Không tải được học phí, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          {bySessions && (
            <SessionBilling
              key={selected.id}
              supabase={supabase}
              teacherId={userId}
              classId={selected.id}
              className={selected.name}
              openSettings={openSettings || params.month !== undefined}
            >
              {settings}
            </SessionBilling>
          )}
          {!bySessions && monthNav}
          {bySessions ? null : price === undefined ? (
            <p className="text-sm text-foreground/70">
              Nhập giá mỗi buổi ở phần Cài đặt học phí để web tính học phí.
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

          {!bySessions && price !== undefined && rows.length > 0 && (
            <ExcelButton
              fileName={`Học phí ${selected.name} tháng ${monthName}`}
              sheets={[
                {
                  name: `Tháng ${monthName}`,
                  rows: [
                    [
                      "Học sinh",
                      "Số buổi tính tiền",
                      "Vắng có phép",
                      "Vắng không phép",
                      "Giá mỗi buổi",
                      "Phải thu",
                      "Đã thu",
                      "Còn thiếu",
                    ],
                    ...rows.map((row) => [
                      row.name,
                      row.charged,
                      row.excused,
                      row.absent,
                      price,
                      row.due,
                      row.paid,
                      Math.max(0, row.due - row.paid),
                    ]),
                    [
                      "Tổng",
                      null,
                      null,
                      null,
                      null,
                      totalDue,
                      totalPaid,
                      totalOwed,
                    ],
                  ],
                },
              ]}
            />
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
          {!bySessions && (
            <TuitionSettings open={openSettings}>{settings}</TuitionSettings>
          )}
        </>
      )}
    </PageShell>
  );
}
