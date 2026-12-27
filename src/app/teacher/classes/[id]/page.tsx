import Link from "next/link";
import { notFound } from "next/navigation";
import ClassNav from "@/components/class-nav";
import PageShell from "@/components/page-shell";
import RemoveStudent from "@/components/remove-student";
import { requireArea } from "@/lib/auth";

type Member = {
  student_id: string;
  joined_at: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

// Trang này chỉ quản lý danh sách lớp. Điểm và bài còn thiếu nằm ở mục Kết quả.
export default async function ClassPage({
  params,
}: PageProps<"/teacher/classes/[id]">) {
  const { id } = await params;
  const { supabase, role } = await requireArea("teacher");

  const [{ data: classRow }, { data: members, error }] = await Promise.all([
    supabase
      .from("classes")
      .select("name, code, grade")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("class_members")
      .select("student_id, joined_at, profiles(full_name, email)")
      .eq("class_id", id)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
  ]);

  if (!classRow) {
    notFound();
  }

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
        <span className="mt-1 inline-block rounded-lg bg-background px-3 py-1 text-base text-accent-dark">
          {classRow.code}
        </span>
      </p>

      {error ? (
        <p className="text-sm text-red-600">
          Không tải được danh sách học sinh, vui lòng tải lại trang.
        </p>
      ) : (
        <>
          <h2 className="mb-1 font-medium">
            Danh sách học sinh ({members.length})
          </h2>
          {members.length === 0 && (
            <p className="text-sm text-foreground/70">
              Chưa có học sinh nào tham gia lớp.
            </p>
          )}
          <ul className="flex flex-col divide-y divide-accent-dark/10 text-sm">
            {members.map(({ student_id, joined_at, profiles }) => {
              const name =
                profiles?.full_name ?? profiles?.email ?? "Học sinh này";
              return (
                <li
                  key={student_id}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    {classRow.grade ? (
                      <span className="text-base font-medium">{name}</span>
                    ) : (
                      <Link
                        href={`/teacher/results/${student_id}?class=${id}`}
                        className="text-base font-medium text-accent-dark"
                      >
                        {name}
                      </Link>
                    )}
                    {profiles?.full_name && (
                      <span className="block text-foreground/70">
                        {profiles.email}
                      </span>
                    )}
                    <span className="block text-foreground/70">
                      Tham gia{" "}
                      {new Date(joined_at).toLocaleDateString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </span>
                  </div>
                  {role === "teacher" && (
                    <RemoveStudent
                      classId={id}
                      studentId={student_id}
                      name={name}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </PageShell>
  );
}
