import type { SupabaseClient } from "@supabase/supabase-js";
import { formatAnswerKey, type Question } from "@/lib/answer-key";
import { formatDate, formatMonth, todayInVietnam } from "@/lib/dates";
import {
  formatDateTime,
  skillLabels,
  stageLabels,
  type StoredFile,
} from "@/lib/homework";
import {
  answerLabel,
  isQuestionLesson,
  ratingLabels,
  type LessonContent,
} from "@/lib/speaking";
import {
  formatExercise,
  kinds,
  type Kind,
  type UnitKey,
  type UnitQuestion,
} from "@/lib/units";
import type { VocabWord } from "@/lib/vocab";
import { downloadExcel, type Cell } from "@/lib/xlsx";

// Supabase trả về tối đa 1000 dòng mỗi lần nên phải đọc từng trang
const PAGE = 1000;

async function readAll<T>(
  supabase: SupabaseClient,
  table: string,
  columns: string,
  // Thứ tự phải cố định thì các trang mới không trùng, không sót
  order: string[],
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    let query = supabase.from(table).select(columns);
    for (const column of order) query = query.order(column);
    const { data, error } = await query.range(
      rows.length,
      rows.length + PAGE - 1,
    );
    if (error) throw error;
    rows.push(...(data as T[]));
    if (data.length < PAGE) return rows;
  }
}

type Student = { student_id: string };
type InClass = { class_id: string };

// Tải mọi thứ giáo viên xem được về một file Excel. Video, ảnh, audio và file bài nộp không
// nằm trong này, chỉ có tên file.
export async function downloadBackup(supabase: SupabaseClient) {
  const read = <T>(table: string, columns: string, ...order: string[]) =>
    readAll<T>(supabase, table, columns, order);
  const [
    classes,
    members,
    parents,
    sessions,
    fees,
    payments,
    notices,
    assignments,
    keys,
    submissions,
    versions,
    lessons,
    comments,
    tests,
    reports,
    sets,
    exercises,
    unitResults,
    announcements,
    documents,
  ] = await Promise.all([
    read<{
      id: string;
      name: string;
      code: string;
      grade: number | null;
      created_at: string;
    }>("classes", "id, name, code, grade, created_at", "created_at", "id"),
    read<
      InClass &
        Student & {
          joined_at: string;
          profiles: { full_name: string | null; email: string | null } | null;
        }
    >(
      "class_members",
      "class_id, student_id, joined_at, profiles(full_name, email)",
      "class_id",
      "student_id",
    ),
    read<
      InClass & { student_name: string; parent_name: string; phone: string }
    >(
      "parent_contacts",
      "class_id, student_name, parent_name, phone",
      "class_id",
      "id",
    ),
    read<
      InClass & {
        held_on: string;
        attendance: (Student & { present: boolean; excused: boolean })[];
      }
    >(
      "class_sessions",
      "class_id, held_on, attendance(student_id, present, excused)",
      "class_id",
      "held_on",
    ),
    read<InClass & { from_month: string; price_per_session: number }>(
      "class_fees",
      "class_id, from_month, price_per_session",
      "class_id",
      "from_month",
    ),
    read<
      InClass & Student & { month: string; amount: number; paid_at: string }
    >(
      "tuition_payments",
      "class_id, student_id, month, amount, paid_at",
      "class_id",
      "month",
      "student_id",
    ),
    read<
      InClass &
        Student & {
          period: number;
          amount: number;
          sent_at: string | null;
          paid_at: string | null;
        }
    >(
      "tuition_notices",
      "class_id, student_id, period, amount, sent_at, paid_at",
      "class_id",
      "student_id",
      "period",
    ),
    read<
      InClass & {
        id: string;
        title: string;
        instructions: string;
        skill: string;
        stage: string;
        due_at: string;
        files: StoredFile[];
        questions: Question[];
      }
    >(
      "assignments",
      "id, class_id, title, instructions, skill, stage, due_at, files, questions",
      "due_at",
      "id",
    ),
    read<{ assignment_id: string; answers: string[][] }>(
      "assignment_keys",
      "assignment_id, answers",
      "assignment_id",
    ),
    read<
      Student & {
        id: string;
        assignment_id: string;
        content: string;
        files: StoredFile[];
        submitted_at: string;
        score: number | null;
        feedback: string;
        answers: string[] | null;
      }
    >(
      "submissions",
      "id, assignment_id, student_id, content, files, submitted_at, score, feedback, answers",
      "submitted_at",
      "id",
    ),
    read<{
      submission_id: string;
      number: number;
      content: string;
      score: number | null;
      feedback: string;
    }>(
      "essay_versions",
      "submission_id, number, content, score, feedback",
      "submission_id",
      "number",
    ),
    read<
      LessonContent & InClass & { id: string; title: string; due_at: string }
    >(
      "lessons",
      "id, class_id, title, due_at, video_id, video_path, sentences",
      "due_at",
      "id",
    ),
    read<
      Student & {
        lesson_id: string;
        sentence: number;
        comment: string;
        rating: string | null;
      }
    >(
      "speaking_comments",
      "lesson_id, student_id, sentence, comment, rating",
      "lesson_id",
      "student_id",
      "sentence",
    ),
    read<
      InClass & {
        title: string;
        held_on: string;
        mini_test_scores: (Student &
          Record<(typeof testColumns)[number], number | null>)[];
      }
    >(
      "mini_tests",
      `class_id, title, held_on, mini_test_scores(student_id, ${testColumns.join(", ")})`,
      "held_on",
      "id",
    ),
    read<InClass & Student & { period: number; comment: string }>(
      "report_comments",
      "class_id, student_id, period, comment",
      "class_id",
      "student_id",
      "period",
    ),
    read<InClass & { title: string; words: VocabWord[] }>(
      "vocab_sets",
      "class_id, title, words",
      "created_at",
      "id",
    ),
    read<{
      id: string;
      grade: number;
      unit: number | null;
      kind: Kind;
      title: string;
      intro: string;
      questions: UnitQuestion[];
      unit_topics: { name: string } | null;
      unit_exercise_keys: { answers: UnitKey[] } | null;
    }>(
      "unit_exercises",
      "id, grade, unit, kind, title, intro, questions, unit_topics(name), unit_exercise_keys(answers)",
      "created_at",
      "id",
    ),
    read<
      Student & {
        exercise_id: string;
        attempts: number;
        first_score: number;
        best_score: number;
        first_at: string;
      }
    >(
      "unit_results",
      "exercise_id, student_id, attempts, first_score, best_score, first_at",
      "exercise_id",
      "student_id",
    ),
    read<InClass & { content: string; created_at: string }>(
      "announcements",
      "class_id, content, created_at",
      "created_at",
      "id",
    ),
    read<
      InClass & {
        title: string;
        link: string | null;
        files: StoredFile[];
        created_at: string;
      }
    >(
      "class_documents",
      "class_id, title, link, files, created_at",
      "created_at",
      "id",
    ),
  ]);

  const byId = <T extends { id: string }>(rows: T[]) =>
    new Map(rows.map((row) => [row.id, row]));
  const classNames = new Map(classes.map(({ id, name }) => [id, name]));
  const people = new Map(
    members.map(({ student_id, profiles }) => [
      student_id,
      profiles?.full_name ?? profiles?.email,
    ]),
  );
  const classOf = ({ class_id }: InClass) => classNames.get(class_id);
  const nameOf = ({ student_id }: Student) =>
    people.get(student_id) ?? "Học sinh đã rời lớp";
  const works = byId(assignments);
  const spoken = byId(lessons);
  const units = byId(exercises);
  const sent = byId(submissions);
  const answersOf = new Map(
    keys.map(({ assignment_id, answers }) => [assignment_id, answers]),
  );
  const fileNames = (files: StoredFile[]) =>
    files.map(({ name }) => name).join("\n");
  const placeOf = (item: (typeof exercises)[number] | undefined) =>
    item?.unit ? `Unit ${item.unit}` : item?.unit_topics?.name;

  const tab = (name: string, columns: string[], rows: Cell[][]) => ({
    name,
    rows: [columns, ...rows],
  });

  await downloadExcel(`Spring English sao luu ${todayInVietnam()}`, [
    tab(
      "Lớp",
      ["Lớp", "Mã lớp", "Khối", "Ngày tạo"],
      classes.map((item) => [
        item.name,
        item.code,
        item.grade,
        formatDateTime(item.created_at),
      ]),
    ),
    tab(
      "Học sinh",
      ["Lớp", "Họ tên", "Email", "Ngày vào lớp"],
      members.map((item) => [
        classOf(item),
        item.profiles?.full_name,
        item.profiles?.email,
        formatDateTime(item.joined_at),
      ]),
    ),
    tab(
      "Phụ huynh",
      ["Lớp", "Học sinh", "Phụ huynh", "Điện thoại"],
      parents.map((item) => [
        classOf(item),
        item.student_name,
        item.parent_name,
        item.phone,
      ]),
    ),
    tab(
      "Điểm danh",
      ["Lớp", "Ngày", "Học sinh", "Điểm danh"],
      sessions.flatMap((item) =>
        item.attendance.map((record) => [
          classOf(item),
          formatDate(item.held_on),
          nameOf(record),
          attendanceLabel(record),
        ]),
      ),
    ),
    tab(
      "Giá mỗi buổi",
      ["Lớp", "Từ tháng", "Giá mỗi buổi"],
      fees.map((item) => [
        classOf(item),
        formatMonth(item.from_month.slice(0, 7)),
        item.price_per_session,
      ]),
    ),
    tab(
      "Học phí đã đóng",
      ["Lớp", "Học sinh", "Kỳ", "Số tiền", "Ngày đóng", "Ngày báo phụ huynh"],
      [
        ...payments.map((item) => [
          classOf(item),
          nameOf(item),
          `Tháng ${formatMonth(item.month.slice(0, 7))}`,
          item.amount,
          formatDateTime(item.paid_at),
        ]),
        ...notices.map((item) => [
          classOf(item),
          nameOf(item),
          `10 buổi lần ${item.period}`,
          item.amount,
          item.paid_at ? formatDateTime(item.paid_at) : "Chưa đóng",
          item.sent_at && formatDateTime(item.sent_at),
        ]),
      ],
    ),
    tab(
      "Bài tập",
      [
        "Lớp",
        "Tên bài",
        "Phần",
        "Kỹ năng",
        "Hạn nộp",
        "Hướng dẫn",
        "Đáp án",
        "Tên file",
      ],
      assignments.map((item) => [
        classOf(item),
        item.title,
        stageLabels[item.stage],
        skillLabels[item.skill],
        formatDateTime(item.due_at),
        item.instructions,
        formatAnswerKey(item.questions, answersOf.get(item.id) ?? []),
        fileNames(item.files),
      ]),
    ),
    tab(
      "Bài nộp",
      [
        "Lớp",
        "Tên bài",
        "Học sinh",
        "Lúc nộp",
        "Điểm",
        "Nhận xét",
        "Bài viết",
        "Câu trả lời",
        "Tên file",
      ],
      submissions.map((item) => {
        const work = works.get(item.assignment_id);
        return [
          work && classOf(work),
          work?.title,
          nameOf(item),
          formatDateTime(item.submitted_at),
          item.score,
          item.feedback,
          item.content,
          item.answers
            ?.map((answer, index) =>
              `${work?.questions[index]?.label ?? index + 1}. ${answer}`.trim(),
            )
            .join("\n"),
          fileNames(item.files),
        ];
      }),
    ),
    tab(
      "Bài viết bản cũ",
      ["Lớp", "Tên bài", "Học sinh", "Bản số", "Điểm", "Nhận xét", "Nội dung"],
      versions.map((item) => {
        const own = sent.get(item.submission_id);
        const work = own && works.get(own.assignment_id);
        return [
          work && classOf(work),
          work?.title,
          own && nameOf(own),
          item.number,
          item.score,
          item.feedback,
          item.content,
        ];
      }),
    ),
    tab(
      "Luyện nói",
      ["Lớp", "Tên bài", "Hạn nộp", "Video", "Các câu"],
      lessons.map((item) => [
        classOf(item),
        item.title,
        formatDateTime(item.due_at),
        item.video_id
          ? `https://youtu.be/${item.video_id}`
          : item.video_path && "Video tải lên",
        item.sentences.map(({ text }) => text).join("\n"),
      ]),
    ),
    tab(
      "Nhận xét bài nói",
      ["Lớp", "Tên bài", "Học sinh", "Câu", "Mức", "Nhận xét"],
      comments.map((item) => {
        const lesson = spoken.get(item.lesson_id);
        return [
          lesson && classOf(lesson),
          lesson?.title,
          nameOf(item),
          lesson && isQuestionLesson(lesson)
            ? answerLabel(lesson, item.sentence)
            : item.sentence + 1,
          item.rating && ratingLabels[item.rating],
          item.comment,
        ];
      }),
    ),
    tab(
      "Mini test",
      [
        "Lớp",
        "Tên bài",
        "Ngày",
        "Học sinh",
        ...testColumns.map((skill) => skillLabels[skill]),
      ],
      tests.flatMap((item) =>
        item.mini_test_scores.map((scores) => [
          classOf(item),
          item.title,
          formatDate(item.held_on),
          nameOf(scores),
          ...testColumns.map((skill) => scores[skill]),
        ]),
      ),
    ),
    tab(
      "Nhận xét báo cáo",
      ["Lớp", "Học sinh", "Báo cáo số", "Nhận xét"],
      reports.map((item) => [
        classOf(item),
        nameOf(item),
        item.period,
        item.comment,
      ]),
    ),
    tab(
      "Từ vựng",
      ["Lớp", "Bộ từ", "Từ", "Phiên âm", "Nghĩa", "Ví dụ"],
      sets.flatMap((item) =>
        item.words.map(({ word, ipa, meaning, example }) => [
          classOf(item),
          item.title,
          word,
          ipa,
          meaning,
          example,
        ]),
      ),
    ),
    tab(
      "Bài Unit",
      [
        "Khối",
        "Unit",
        "Dạng bài",
        "Tên bài",
        "Đoạn văn",
        "Câu hỏi",
        "Đáp án",
        "Giải thích",
      ],
      exercises.map((item) => {
        const { text, key, explain } = formatExercise(
          item.kind,
          item.intro,
          item.questions,
          item.unit_exercise_keys?.answers ?? [],
        );
        return [
          item.grade,
          placeOf(item),
          kinds[item.kind]?.label,
          item.title,
          item.intro,
          text,
          key,
          explain,
        ];
      }),
    ),
    tab(
      "Kết quả Unit",
      [
        "Unit",
        "Tên bài",
        "Học sinh",
        "Điểm lần đầu",
        "Điểm cao nhất",
        "Số lần làm",
        "Làm lần đầu lúc",
      ],
      unitResults.map((item) => {
        const exercise = units.get(item.exercise_id);
        return [
          placeOf(exercise),
          exercise?.title,
          nameOf(item),
          item.first_score,
          item.best_score,
          item.attempts,
          formatDateTime(item.first_at),
        ];
      }),
    ),
    tab(
      "Thông báo",
      ["Lớp", "Ngày", "Nội dung"],
      announcements.map((item) => [
        classOf(item),
        formatDateTime(item.created_at),
        item.content,
      ]),
    ),
    tab(
      "Tài liệu",
      ["Lớp", "Ngày", "Tên", "Link", "Tên file"],
      documents.map((item) => [
        classOf(item),
        formatDateTime(item.created_at),
        item.title,
        item.link,
        fileNames(item.files),
      ]),
    ),
  ]);
}

const testColumns = [
  "listening",
  "speaking",
  "reading",
  "writing",
  "vocabulary",
] as const;

export const attendanceLabel = ({
  present,
  excused,
}: {
  present: boolean;
  excused: boolean;
}) => (present ? "Có mặt" : excused ? "Vắng có phép" : "Vắng không phép");
