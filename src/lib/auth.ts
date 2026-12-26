import { redirect } from "next/navigation";
import { cache } from "react";
import { areaOf, toRole, type Area } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

// Gọi nhiều lần trong một trang thì cũng chỉ hỏi database một lần
export const requireArea = cache(async (area: Area) => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect(`/${area}/login`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.sub)
    .single();

  const role = toRole(profile?.role);
  if (areaOf(role) !== area) {
    redirect(`/${areaOf(role)}`);
  }

  return {
    supabase,
    role,
    userId: user.sub,
    displayName: profile?.full_name ?? user.email,
  };
});

async function findClass(id: string | string[] | undefined) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("classes")
    .select("id, name, grade, teacher_id")
    .eq("id", String(id))
    .maybeSingle();
  return data;
}

export function studentClassPath({
  id,
  grade,
}: {
  id: string;
  grade: number | null;
}) {
  return grade ? `/student/units?class=${id}` : `/student/classes/${id}`;
}

// Học sinh phải vào một lớp rồi mới xem được bài và kết quả của lớp đó.
// Database chỉ trả về lớp em đã tham gia; không có thì về danh sách lớp.
// Lớp THCS chỉ học theo Unit, các lớp khác thì không có Unit. Bỏ trống area là lớp nào cũng được.
export async function requireStudentClass(
  classId: string | string[] | undefined,
  area?: "units" | "lessons",
) {
  const [session, studentClass] = await Promise.all([
    requireArea("student"),
    findClass(classId),
  ]);

  if (!studentClass) {
    redirect("/student");
  }
  if (area && (area === "units") !== Boolean(studentClass.grade)) {
    redirect(studentClassPath(studentClass));
  }

  return { ...session, studentClass };
}

// Bài và kết quả của giáo viên nằm trong từng lớp, nên trang nào cũng cần biết lớp.
// Lớp THCS chỉ có Unit, các lớp khác thì có luyện nói và bài tập.
export async function requireTeacherClass(
  classId: string | string[] | undefined,
  area?: "units" | "lessons",
) {
  const [session, classRow] = await Promise.all([
    requireArea("teacher"),
    findClass(classId),
  ]);

  if (!classRow) {
    redirect("/teacher");
  }
  if (area && (area === "units") !== Boolean(classRow.grade)) {
    redirect(`/teacher/classes/${classRow.id}`);
  }

  return { ...session, classRow };
}
