export type ParentContact = {
  student_name: string;
  parent_name: string;
  phone: string;
  student_id: string | null;
};

export function normalizePhone(value: string): string | null {
  // Bảng tính hay làm mất số 0 ở đầu
  const digits = value.replace(/\D/g, "").replace(/^84(?=\d{9}$)/, "");
  const phone = digits.length === 9 ? `0${digits}` : digits;
  return /^0[35789]\d{8}$/.test(phone) ? phone : null;
}

export function normalizeName(name: string) {
  return name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

const phoneTitle = /sđt|sdt|điện thoại|dien thoai|phone|zalo|số đt/i;
const parentTitle = /phụ huynh|phu huynh|\bph\b|\bbố\b|\bmẹ\b|\bba\b|parent/i;
const nameTitle = /tên|học sinh|học viên|name|hoc sinh/i;

// Đoán cột theo dòng tiêu đề; không có tiêu đề thì đoán theo nội dung
function findColumns(rows: string[][]) {
  const headerAt = rows.findIndex(
    (row) =>
      row.some((cell) => phoneTitle.test(cell) && !normalizePhone(cell)) &&
      row.some((cell) => nameTitle.test(cell))
  );
  if (headerAt >= 0) {
    const header = rows[headerAt];
    const find = (test: (cell: string) => boolean) => header.findIndex(test);
    const isPhone = (cell: string) => phoneTitle.test(cell);
    const isParent = (cell: string) => parentTitle.test(cell);
    // Có cả số của học sinh và phụ huynh thì lấy số phụ huynh
    const parentPhone = find((cell) => isPhone(cell) && isParent(cell));
    return {
      body: rows.slice(headerAt + 1),
      phone: parentPhone >= 0 ? parentPhone : find(isPhone),
      name: find((cell) => nameTitle.test(cell) && !isPhone(cell) && !isParent(cell)),
      parent: find((cell) => isParent(cell) && !isPhone(cell)),
    };
  }
  const width = Math.max(0, ...rows.map((row) => row.length));
  const best = (test: (cell: string) => boolean) => {
    const counts = Array.from(
      { length: width },
      (_, column) => rows.filter((row) => test(row[column] ?? "")).length
    );
    const most = Math.max(0, ...counts);
    return most === 0 ? -1 : counts.indexOf(most);
  };
  return {
    body: rows,
    phone: best((cell) => normalizePhone(cell) !== null),
    name: best((cell) => /\p{L}+\s+\p{L}+/u.test(cell)),
    parent: -1,
  };
}

export function readContacts(rows: string[][]): {
  contacts: ParentContact[];
  problems: string[];
} {
  const { body, phone, name, parent } = findColumns(rows);
  if (phone < 0 || name < 0) {
    return {
      contacts: [],
      problems: ["Không thấy cột họ tên học sinh và cột số điện thoại."],
    };
  }
  const contacts: ParentContact[] = [];
  const problems: string[] = [];
  for (const row of body) {
    const studentName = (row[name] ?? "").replace(/\s+/g, " ").trim();
    const rawPhone = row[phone] ?? "";
    if (!studentName && !rawPhone) continue;
    // Một ô có hai số thì lấy số đầu tiên dùng được
    const number = [rawPhone, ...rawPhone.split(/[/,;\n]| - /)]
      .map(normalizePhone)
      .find((item) => item !== null);
    if (!studentName || !number) {
      problems.push(
        `${studentName || "Dòng không có tên"}: ${rawPhone ? `số "${rawPhone}" không đúng` : "chưa có số điện thoại"}`
      );
      continue;
    }
    contacts.push({
      student_name: studentName.slice(0, 100),
      parent_name: (parent >= 0 ? (row[parent] ?? "") : "").slice(0, 100),
      phone: number,
      student_id: null,
    });
  }
  return { contacts, problems };
}

// Ghép tay được ưu tiên. Trùng tên (hai học sinh hoặc hai dòng) thì không tự ghép,
// để không gửi nhầm kết quả của em này cho phụ huynh em khác.
export function matchContacts(
  students: { id: string; name: string | null }[],
  contacts: ParentContact[]
): Map<string, ParentContact> {
  const matched = new Map<string, ParentContact>();
  for (const contact of contacts) {
    if (contact.student_id) matched.set(contact.student_id, contact);
  }
  const loose = contacts.filter((contact) => !contact.student_id);
  for (const student of students) {
    if (matched.has(student.id) || !student.name) continue;
    const key = normalizeName(student.name);
    const sameStudents = students.filter(
      (item) => item.name && normalizeName(item.name) === key
    );
    const sameContacts = loose.filter(
      (item) => normalizeName(item.student_name) === key
    );
    if (sameStudents.length === 1 && sameContacts.length === 1) {
      matched.set(student.id, sameContacts[0]);
    }
  }
  return matched;
}

export function money(amount: number) {
  return `${amount.toLocaleString("vi-VN")} đ`;
}

export type Fee = { from_month: string; price_per_session: number };

// Giá của một buổi là giá áp dụng cho tháng có buổi đó; null nếu tháng đó chưa đặt giá
export function periodFee(days: string[], fees: Fee[]) {
  let amount = 0;
  const groups = new Map<number, number>();
  for (const day of days) {
    const fee = fees
      .filter((item) => item.from_month <= day)
      .sort((a, b) => b.from_month.localeCompare(a.from_month))[0];
    if (!fee) return null;
    amount += fee.price_per_session;
    groups.set(
      fee.price_per_session,
      (groups.get(fee.price_per_session) ?? 0) + 1
    );
  }
  return {
    amount,
    detail:
      [...groups]
        .map(([price, count]) => `${count} buổi × ${money(price)}`)
        .join(" + ") || "0 buổi",
  };
}

export function parentMessage({
  studentName,
  className,
  sessions,
  from,
  to,
  comment,
  fee,
  excused,
}: {
  studentName: string;
  className: string;
  sessions: string;
  from: string;
  to: string;
  comment: string;
  fee: { amount: number; detail: string };
  // Số buổi vắng có phép trong kỳ
  excused: number;
}) {
  return [
    `Kính gửi phụ huynh em ${studentName},`,
    `Em vừa học xong buổi ${sessions} của lớp ${className} (từ ${from} đến ${to}).`,
    "",
    "KẾT QUẢ VÀ NHẬN XÉT",
    comment,
    "",
    "HỌC PHÍ",
    `${fee.detail} = ${money(fee.amount)}`,
    ...(excused > 0
      ? [`Em nghỉ có phép ${excused} buổi nên không tính học phí các buổi đó.`]
      : []),
    ...(fee.amount > 0
      ? [
          `Phụ huynh vui lòng chuyển khoản theo mã QR gửi kèm. Nội dung: ${studentName}, buổi ${sessions}.`,
        ]
      : []),
    "",
    "Cảm ơn phụ huynh.",
  ].join("\n");
}
