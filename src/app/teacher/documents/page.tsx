import ActionForm from "@/components/action-form";
import ClassDocuments from "@/components/class-documents";
import ClassNav from "@/components/class-nav";
import ConfirmButton from "@/components/confirm-button";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import { requireTeacherClass } from "@/lib/auth";
import { createDocument, deleteDocument } from "./actions";

export default async function TeacherDocumentsPage({
  searchParams,
}: PageProps<"/teacher/documents">) {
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
        current="/teacher/documents"
      />
      <details className="mb-6 rounded-2xl border border-accent-dark/20 px-4 py-3">
        <summary className="cursor-pointer font-medium text-accent-dark">
          Thêm tài liệu
        </summary>
        <div className="mt-4">
          <ActionForm
            action={createDocument}
            buttonLabel="Thêm"
            upload={{
              label: "File Word, PDF, ảnh (tối đa 10 MB) hoặc audio",
              folder: "document",
              audio: true,
            }}
            resetOnSuccess
          >
            <input type="hidden" name="classId" value={classRow.id} />
            <Field label="Tên tài liệu">
              <input
                name="title"
                required
                maxLength={200}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
            <Field label="Link (Google Drive, YouTube...), dùng khi file quá nặng">
              <input
                name="link"
                type="url"
                maxLength={2000}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
          </ActionForm>
        </div>
      </details>
      <ClassDocuments
        supabase={supabase}
        classId={classRow.id}
        tools={({ id, title }) => (
          <ConfirmButton
            action={deleteDocument.bind(null, id)}
            label="Xóa"
            message={`Xóa tài liệu "${title}"? Không khôi phục lại được.`}
            danger
          />
        )}
      />
    </PageShell>
  );
}
