"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveParentContacts } from "@/app/teacher/tuition/actions";
import { inputClass } from "@/components/field";
import {
  matchContacts,
  normalizeName,
  readContacts,
  type ParentContact,
} from "@/lib/parents";
import { readSheet, readTable } from "@/lib/read-sheet";

export default function ParentContacts({
  classId,
  students,
  contacts,
}: {
  classId: string;
  students: { id: string; name: string }[];
  contacts: ParentContact[];
}) {
  const router = useRouter();
  const [pasted, setPasted] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [problems, setProblems] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const matched = matchContacts(students, contacts);
  const missing = students.filter((student) => !matched.has(student.id));
  const used = new Set(matched.values());

  function save(next: ParentContact[], success: string) {
    startTransition(async () => {
      try {
        const result = await saveParentContacts(classId, next);
        if (!result.error) router.refresh();
        setMessage(result.error ? result : { success });
      } catch {
        setMessage({ error: "Có lỗi xảy ra, vui lòng thử lại." });
      }
    });
  }

  function importRows(rows: string[][]) {
    const result = readContacts(rows);
    setMessage({});
    setProblems(result.problems);
    if (result.contacts.length === 0) return;
    if (
      contacts.length > 0 &&
      !window.confirm("Thay danh sách phụ huynh cũ của lớp này bằng danh sách mới?")
    ) {
      return;
    }
    // Giữ lại những dòng đã ghép tay lần trước
    const next = result.contacts.map((contact) => ({
      ...contact,
      student_id:
        contacts.find(
          (old) =>
            old.phone === contact.phone &&
            normalizeName(old.student_name) ===
              normalizeName(contact.student_name)
        )?.student_id ?? null,
    }));
    save(next, `Đã lưu ${next.length} số điện thoại.`);
    setPasted("");
  }

  return (
    <details
      open={contacts.length === 0}
      className="rounded-2xl border border-accent-dark/20 px-4 py-3"
    >
      <summary className="cursor-pointer font-medium text-accent-dark">
        Số Zalo phụ huynh ({matched.size}/{students.length} học sinh đã có số)
      </summary>
      <div className="mt-3 flex flex-col gap-3 text-sm">
        <p className="text-foreground/70">
          Chọn file Excel, web tự lưu. File cần có cột họ tên học sinh và cột số
          điện thoại phụ huynh. Google Sheets thì bấm Tệp, Tải xuống, Microsoft
          Excel, hoặc chép các ô rồi dán vào khung dưới.
        </p>
        <input
          type="file"
          accept=".xlsx,.csv"
          aria-label="Chọn file danh sách phụ huynh"
          disabled={pending}
          className="min-w-0"
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            try {
              importRows(await readSheet(file));
            } catch {
              setMessage({
                error: "Không đọc được file này. Hãy lưu lại dạng .xlsx hoặc .csv.",
              });
            }
            input.value = "";
          }}
        />
        <textarea
          rows={3}
          value={pasted}
          onChange={(event) => setPasted(event.target.value)}
          aria-label="Dán danh sách phụ huynh"
          placeholder="Dán các ô chép từ Google Sheets vào đây"
          className={inputClass}
        />
        <button
          type="button"
          disabled={pending || !pasted.trim()}
          onClick={() => importRows(readTable(pasted))}
          className="self-start rounded-full bg-accent-dark px-5 py-3 font-medium text-white disabled:opacity-60"
        >
          {pending ? "Đang lưu..." : "Lưu danh sách đã dán"}
        </button>
        <div aria-live="polite">
          {message.error && <p className="text-red-600">{message.error}</p>}
          {message.success && (
            <p className="text-accent-dark">{message.success}</p>
          )}
          {problems.length > 0 && (
            <ul className="text-red-600">
              {problems.map((problem, index) => (
                <li key={index}>{problem}</li>
              ))}
            </ul>
          )}
        </div>
        {contacts.length > 0 && (
          <ul className="flex flex-col divide-y divide-accent-dark/10">
            {contacts.map((contact, index) => (
              <li
                key={index}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              >
                <span className="min-w-0 break-words">
                  <span className="font-medium">{contact.student_name}</span>
                  {contact.parent_name && ` (${contact.parent_name})`}
                  {", "}
                  {contact.phone}
                </span>
                {!used.has(contact) && (
                  <label className="flex flex-wrap items-center gap-2 text-red-600">
                    Chưa khớp tên học sinh nào
                    <select
                      value=""
                      disabled={pending}
                      onChange={(event) =>
                        save(
                          contacts.map((item) =>
                            item === contact
                              ? { ...item, student_id: event.target.value }
                              : item
                          ),
                          "Đã ghép."
                        )
                      }
                      className="rounded-lg border border-accent-dark/20 px-2 py-1 text-foreground"
                    >
                      <option value="">Chọn học sinh</option>
                      {missing.map((student) => (
                        <option key={student.id} value={student.id}>
                          {student.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
        {contacts.length > 0 && missing.length > 0 && (
          <p className="text-red-600">
            Chưa có số phụ huynh: {missing.map((item) => item.name).join(", ")}
          </p>
        )}
      </div>
    </details>
  );
}
