import ActionForm from "@/components/action-form";
import ClassNav from "@/components/class-nav";
import ClassNews from "@/components/class-news";
import ConfirmButton from "@/components/confirm-button";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import { requireTeacherClass } from "@/lib/auth";
import { createAnnouncement, deleteAnnouncement } from "./actions";

export default async function TeacherNewsPage({
  searchParams,
}: PageProps<"/teacher/news">) {
  const { supabase, role, classRow } = await requireTeacherClass(
    (await searchParams).class,
  );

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
        current="/teacher/news"
      />
      <div className="mb-8">
        <ActionForm
          action={createAnnouncement}
          buttonLabel="Gửi cả lớp"
          confirmMessage="Gửi thông báo này lên chuông và email của cả lớp?"
          resetOnSuccess
        >
          <input type="hidden" name="classId" value={classRow.id} />
          <Field label="Thông báo cho cả lớp">
            <textarea
              name="content"
              required
              maxLength={3000}
              rows={4}
              className={inputClass}
            />
          </Field>
        </ActionForm>
      </div>
      <ClassNews
        supabase={supabase}
        classId={classRow.id}
        tools={(id) => (
          <ConfirmButton
            action={deleteAnnouncement.bind(null, id)}
            label="Xóa"
            message="Xóa thông báo này? Email đã gửi thì không lấy lại được."
            danger
          />
        )}
      />
    </PageShell>
  );
}
