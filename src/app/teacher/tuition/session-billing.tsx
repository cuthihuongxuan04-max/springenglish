import type { ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import ActionForm from "@/components/action-form";
import ExcelButton from "@/components/excel-button";
import ParentContacts from "@/components/parent-contacts";
import ParentMessage from "@/components/parent-message";
import PaymentQr from "@/components/payment-qr";
import { formatDate } from "@/lib/dates";
import {
  matchContacts,
  money,
  parentMessage,
  periodFee,
  type Fee,
  type ParentContact,
} from "@/lib/parents";
import { QR_BUCKET, qrPath } from "@/lib/payment-qr";
import {
  loadClassData,
  reportTitle,
  SESSIONS_PER_REPORT,
  studentProgress,
} from "@/lib/progress";
import { saveNotice } from "./actions";
import TuitionSettings from "./tuition-settings";

type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};
type Notice = {
  student_id: string;
  period: number;
  amount: number;
  sent_at: string | null;
  paid_at: string | null;
};

const day = (value: string) =>
  new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

// Học phí thu sau mỗi 10 buổi của từng học sinh, kèm tin nhắn gửi phụ huynh
export default async function SessionBilling({
  supabase,
  teacherId,
  classId,
  className,
  openSettings,
  children,
}: {
  supabase: SupabaseClient;
  teacherId: string;
  classId: string;
  className: string;
  openSettings: boolean;
  // Phần cài đặt chung: cách thu và giá mỗi buổi
  children: ReactNode;
}) {
  const [data, members, fees, contacts, notices, qr] = await Promise.all([
    loadClassData(supabase, classId),
    supabase
      .from("class_members")
      .select("student_id, profiles(full_name, email)")
      .eq("class_id", classId)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    supabase
      .from("class_fees")
      .select("from_month, price_per_session")
      .eq("class_id", classId)
      .overrideTypes<Fee[], { merge: false }>(),
    supabase
      .from("parent_contacts")
      .select("student_name, parent_name, phone, student_id")
      .eq("class_id", classId)
      .order("student_name")
      .overrideTypes<ParentContact[], { merge: false }>(),
    supabase
      .from("tuition_notices")
      .select("student_id, period, amount, sent_at, paid_at")
      .eq("class_id", classId)
      .overrideTypes<Notice[], { merge: false }>(),
    // Chưa có ảnh thì trả về lỗi, coi như chưa cài mã QR
    supabase.storage
      .from(QR_BUCKET)
      .createSignedUrl(qrPath(teacherId), 3 * 60 * 60),
  ]);
  if (!data || members.error || fees.error || contacts.error || notices.error) {
    return (
      <p className="text-sm text-red-600">
        Không tải được học phí, vui lòng tải lại trang.
      </p>
    );
  }

  const qrUrl = qr.data?.signedUrl ?? null;
  const students = members.data.map((member) => ({
    id: member.student_id,
    name: member.profiles?.full_name ?? member.profiles?.email ?? "Học sinh",
  }));
  const matched = matchContacts(students, contacts.data);
  const waiting: string[] = [];

  const periods = students.flatMap((student) => {
    const progress = studentProgress(data, student.id, student.name);
    const days = data.sessions
      .flatMap(({ held_on: day, attendance }) => {
        const record = attendance.find(
          (item) => item.student_id === student.id,
        );
        return record ? [{ day, excused: record.excused }] : [];
      })
      .sort((a, b) => a.day.localeCompare(b.day));
    waiting.push(`${student.name}: ${progress.sessionsToNextReport} buổi`);
    return progress.reports.map((report) => {
      const last = report.period * SESSIONS_PER_REPORT;
      const first = last - SESSIONS_PER_REPORT;
      // Vắng có phép vẫn đếm đủ 10 buổi nhưng không tính tiền
      const charged = days
        .slice(first, last)
        .flatMap(({ day, excused }) => (excused ? [] : [day]));
      const fee = periodFee(charged, fees.data);
      return {
        key: `${student.id}-${report.period}`,
        student,
        report,
        fee,
        contact: matched.get(student.id),
        notice: notices.data.find(
          (item) =>
            item.student_id === student.id && item.period === report.period,
        ),
        message:
          fee &&
          parentMessage({
            studentName: student.name,
            className,
            sessions: `${first + 1} đến ${last}`,
            from: formatDate(report.from),
            to: formatDate(report.to),
            comment: report.editedComment ?? report.autoComment,
            fee,
            excused: report.excused,
          }),
      };
    });
  });
  type Period = (typeof periods)[number];

  const groups = [
    {
      title: "Cần gửi phụ huynh",
      items: periods.filter(
        ({ notice }) => !notice?.sent_at && !notice?.paid_at,
      ),
    },
    {
      title: "Đã gửi, chờ đóng học phí",
      items: periods.filter(({ notice }) => notice?.sent_at && !notice.paid_at),
    },
  ];
  const paid = periods.filter(({ notice }) => notice?.paid_at);

  function noticeForm(
    { student, report, fee }: Period,
    label: string,
    next: { sent: boolean; paid: boolean },
    quiet = false,
  ) {
    return (
      <ActionForm action={saveNotice} buttonLabel={label} quiet={quiet}>
        <input type="hidden" name="classId" value={classId} />
        <input type="hidden" name="studentId" value={student.id} />
        <input type="hidden" name="period" value={report.period} />
        <input type="hidden" name="amount" value={fee?.amount ?? 0} />
        <input type="hidden" name="sent" value={String(next.sent)} />
        <input type="hidden" name="paid" value={String(next.paid)} />
      </ActionForm>
    );
  }

  function periodCard(item: Period) {
    const { key, student, report, fee, contact, notice, message } = item;
    const sent = Boolean(notice?.sent_at);
    return (
      <li
        key={key}
        className="flex flex-col gap-3 rounded-2xl border border-accent-dark/20 px-4 py-3"
      >
        <div className="text-sm">
          <p className="break-words text-base font-medium">{student.name}</p>
          <p className="text-foreground/70">{reportTitle(report)}</p>
          {fee ? (
            <p>
              {fee.detail} ={" "}
              <span className="font-medium">{money(fee.amount)}</span>
              {report.absent > report.excused &&
                ` (vắng không phép ${report.absent - report.excused} buổi)`}
              {report.excused > 0 &&
                ` (vắng có phép ${report.excused} buổi, không tính tiền)`}
            </p>
          ) : (
            <p className="text-red-600">
              Chưa có giá buổi học cho những buổi này. Mở Cài đặt học phí ở cuối
              trang, chọn đúng tháng bắt đầu rồi đặt giá.
            </p>
          )}
          {!contact && (
            <p className="text-red-600">
              Chưa có số Zalo phụ huynh, thêm ở Cài đặt học phí cuối trang.
            </p>
          )}
          {notice?.sent_at && (
            <p className="text-accent-dark">
              Đã gửi ngày {day(notice.sent_at)}
            </p>
          )}
          {notice?.paid_at && (
            <p className="text-accent-dark">
              Đã đóng {money(notice.amount)} ngày {day(notice.paid_at)}
            </p>
          )}
        </div>
        {message && !notice?.paid_at && (
          <ParentMessage
            key={message}
            text={message}
            phone={contact?.phone ?? null}
            qrUrl={qrUrl}
          />
        )}
        {fee && (
          <div className="flex flex-wrap gap-2">
            {notice?.paid_at ? (
              noticeForm(
                item,
                "Bỏ đánh dấu đã đóng",
                { sent, paid: false },
                true,
              )
            ) : (
              <>
                {sent
                  ? noticeForm(
                      item,
                      "Bỏ đánh dấu đã gửi",
                      { sent: false, paid: false },
                      true,
                    )
                  : noticeForm(item, "Đánh dấu đã gửi", {
                      sent: true,
                      paid: false,
                    })}
                {noticeForm(item, "Đã đóng tiền", { sent, paid: true }, !sent)}
              </>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {periods.length > 0 && (
        <ExcelButton
          fileName={`Học phí ${className}`}
          sheets={[
            {
              name: "Học phí",
              rows: [
                [
                  "Học sinh",
                  "Kỳ",
                  "Từ ngày",
                  "Đến ngày",
                  "Vắng có phép",
                  "Vắng không phép",
                  "Phải thu",
                  "Đã gửi phụ huynh",
                  "Đã đóng",
                ],
                ...periods.map(({ student, report, fee, notice }) => [
                  student.name,
                  `Lần ${report.period}`,
                  formatDate(report.from),
                  formatDate(report.to),
                  report.excused,
                  report.absent - report.excused,
                  notice?.paid_at ? notice.amount : fee?.amount,
                  notice?.sent_at ? day(notice.sent_at) : "Chưa",
                  notice?.paid_at ? day(notice.paid_at) : "Chưa",
                ]),
              ],
            },
          ]}
        />
      )}
      {groups.map(({ title, items }) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="mt-2 font-medium">
            {title} ({items.length})
          </h2>
          {items.length > 0 && (
            <ul className="flex flex-col gap-3">{items.map(periodCard)}</ul>
          )}
        </section>
      ))}
      {paid.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-accent-dark">
            Đã đóng ({paid.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">{paid.map(periodCard)}</ul>
        </details>
      )}
      {waiting.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-accent-dark">
            Còn bao nhiêu buổi nữa tới kỳ sau
          </summary>
          <ul className="mt-2">
            {waiting.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </details>
      )}
      <TuitionSettings open={openSettings}>
        {children}
        <PaymentQr teacherId={teacherId} url={qrUrl} />
        <ParentContacts
          classId={classId}
          students={students}
          contacts={contacts.data}
        />
      </TuitionSettings>
    </div>
  );
}
