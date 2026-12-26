import Form from "next/form";
import Link from "next/link";
import ActionForm from "@/components/action-form";
import ClassTabs from "@/components/class-tabs";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import { requireArea } from "@/lib/auth";
import { formatDate, isDate, todayInVietnam } from "@/lib/dates";
import { deleteSession, saveAttendance } from "./actions";

type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

type Session = {
  id: string;
  held_on: string;
  attendance: { student_id: string; present: boolean; excused: boolean }[];
};

const statuses = [
  { value: "present", label: "Có mặt" },
  { value: "excused", label: "Vắng có phép" },
  { value: "absent", label: "Vắng không phép" },
  { value: "none", label: "Không tính" },
];

export default async function AttendancePage({
  searchParams,
}: PageProps<"/teacher/attendance">) {
  const params = await searchParams;
  const { supabase, role, displayName } = await requireArea("teacher");

  const { data: classes, error: classesError } = await supabase
    .from("classes")
    .select("id, name")
    // Lớp THCS không điểm danh và không thu học phí
    .is("grade", null)
    .order("created_at", { ascending: false });
  const selected =
    classes?.find((item) => item.id === params.class) ?? classes?.[0];

  if (!selected) {
    return (
      <PageShell
        role={role}
        title="Điểm danh"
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

  const today = todayInVietnam();
  const date =
    isDate(params.date) && params.date <= today ? params.date : today;

  const [{ data: members, error: membersError }, { data: sessions, error }] =
    await Promise.all([
      supabase
        .from("class_members")
        .select("student_id, profiles(full_name, email)")
        .eq("class_id", selected.id)
        .order("joined_at")
        .overrideTypes<Member[], { merge: false }>(),
      supabase
        .from("class_sessions")
        .select("id, held_on, attendance(student_id, present, excused)")
        .eq("class_id", selected.id)
        .order("held_on", { ascending: false })
        .overrideTypes<Session[], { merge: false }>(),
    ]);
  const session = sessions?.find((item) => item.held_on === date);

  function statusOf(studentId: string) {
    if (!session) return "present";
    const record = session.attendance.find(
      (item) => item.student_id === studentId,
    );
    if (!record) return "none";
    if (record.present) return "present";
    return record.excused ? "excused" : "absent";
  }

  return (
    <PageShell
      role={role}
      title="Điểm danh"
      subtitle={displayName}
      back="/teacher"
    >
      <ClassTabs
        classes={classes!}
        selectedId={selected.id}
        path="/teacher/attendance"
        query={{ date }}
      />

      <Form
        key={date}
        action="/teacher/attendance"
        className="mb-6 flex items-end gap-3"
      >
        <input type="hidden" name="class" value={selected.id} />
        <Field label="Ngày học">
          <input
            type="date"
            name="date"
            required
            max={today}
            defaultValue={date}
            className={inputClass}
          />
        </Field>
        <button
          type="submit"
          className="rounded-full border border-accent-dark/30 px-5 py-2 text-sm font-medium text-accent-dark"
        >
          Chọn ngày
        </button>
      </Form>

      {(membersError || error) && (
        <p className="text-sm text-red-600">
          Không tải được dữ liệu điểm danh, vui lòng tải lại trang.
        </p>
      )}

      {members?.length === 0 && (
        <p className="text-sm text-foreground/70">
          Lớp này chưa có học sinh nào.
        </p>
      )}

      {members && members.length > 0 && sessions && (
        <>
          <h2 className="mb-1 font-medium">
            Buổi {formatDate(date)}
            {session ? " (đã điểm danh)" : " (chưa điểm danh)"}
          </h2>
          <p className="mb-3 text-sm text-foreground/70">
            Vắng có phép không tính tiền buổi đó, vắng không phép vẫn tính. Chọn
            &quot;Không tính&quot; nếu em ấy chưa vào lớp.
          </p>
          <ActionForm
            key={`${selected.id}-${date}`}
            action={saveAttendance}
            buttonLabel="Lưu điểm danh"
          >
            <input type="hidden" name="classId" value={selected.id} />
            <input type="hidden" name="heldOn" value={date} />
            {members.map((member) => (
              <fieldset
                key={member.student_id}
                className="min-w-0 border-b border-accent-dark/10 pb-3"
              >
                <legend className="mb-2 break-words font-medium">
                  {member.profiles?.full_name ?? member.profiles?.email}
                </legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {statuses.map(({ value, label }) => (
                    <label
                      key={value}
                      className="cursor-pointer rounded-xl border border-accent-dark/20 px-2 py-2 text-center text-sm text-foreground/70 has-checked:border-accent-dark has-checked:bg-accent-dark/10 has-checked:font-medium has-checked:text-accent-dark has-focus-visible:outline-2 has-focus-visible:outline-accent-dark"
                    >
                      <input
                        type="radio"
                        name={`status-${member.student_id}`}
                        value={value}
                        defaultChecked={statusOf(member.student_id) === value}
                        className="sr-only"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </ActionForm>
          {session && (
            <ActionForm
              action={deleteSession}
              buttonLabel="Xóa buổi này"
              confirmMessage={`Xóa điểm danh ngày ${formatDate(date)}? Buổi này sẽ không được tính học phí nữa.`}
              quiet
            >
              <input type="hidden" name="sessionId" value={session.id} />
            </ActionForm>
          )}
        </>
      )}

      {sessions && sessions.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 font-medium">
            Các buổi đã điểm danh ({sessions.length})
          </h2>
          <ul className="flex flex-col divide-y divide-accent-dark/10 text-sm">
            {sessions.map((item) => {
              const present = item.attendance.filter((a) => a.present).length;
              const excused = item.attendance.filter((a) => a.excused).length;
              return (
                <li key={item.id}>
                  <Link
                    href={{
                      pathname: "/teacher/attendance",
                      query: { class: selected.id, date: item.held_on },
                    }}
                    className="flex justify-between gap-4 py-3"
                  >
                    <span className="font-medium text-accent-dark">
                      {formatDate(item.held_on)}
                    </span>
                    <span className="text-foreground/70">
                      Có mặt {present}, vắng {item.attendance.length - present}
                      {excused > 0 && ` (${excused} có phép)`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </PageShell>
  );
}
