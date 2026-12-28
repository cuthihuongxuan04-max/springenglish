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
import type { Cell } from "@/lib/xlsx";

type Student = { student_id: string };
type InClass = { class_id: string };

// Kết quả của private.backup_data trong supabase-setup.sql. Bảng không có dòng nào thì là null.
type Tables = {
  classes: {
    id: string;
    name: string;
    code: string;
    grade: number | null;
    created_at: string;
  };
  members: InClass &
    Student & {
      joined_at: string;
      full_name: string | null;
      email: string | null;
    };
  parents: InClass & {
    student_name: string;
    parent_name: string;
    phone: string;
  };
  attendance: InClass &
    Student & { held_on: string; present: boolean; excused: boolean };
  fees: InClass & { from_month: string; price_per_session: number };
  payments: InClass &
    Student & { month: string; amount: number; paid_at: string };
  notices: InClass &
    Student & {
      period: number;
      amount: number;
      sent_at: string | null;
      paid_at: string | null;
    };
  assignments: InClass & {
    id: string;
    title: string;
    instructions: string;
    skill: string;
    stage: string;
    due_at: string;
    files: StoredFile[];
    questions: Question[];
    key: string[][] | null;
  };
  submissions: Student & {
    id: string;
    assignment_id: string;
    content: string;
    files: StoredFile[];
    submitted_at: string;
    score: number | null;
    feedback: string;
    answers: string[] | null;
  };
  versions: {
    submission_id: string;
    number: number;
    content: string;
    score: number | null;
    feedback: string;
  };
  lessons: LessonContent &
    InClass & { id: string; title: string; due_at: string };
  comments: Student & {
    lesson_id: string;
    sentence: number;
    comment: string;
    rating: string | null;
  };
  tests: InClass &
    Student & { title: string; held_on: string } & Record<
      (typeof testColumns)[number],
      number | null
    >;
  reports: InClass & Student & { period: number; comment: string };
  sets: InClass & { title: string; words: VocabWord[] };
  exercises: {
    id: string;
    grade: number;
    unit: number | null;
    kind: Kind;
    title: string;
    intro: string;
    questions: UnitQuestion[];
    topic: string | null;
    key: UnitKey[] | null;
  };
  unit_results: Student & {
    exercise_id: string;
    attempts: number;
    first_score: number;
    best_score: number;
    first_at: string;
  };
  announcements: InClass & { content: string; created_at: string };
  documents: InClass & {
    title: string;
    link: string | null;
    files: StoredFile[];
    created_at: string;
  };
};
export type Backup = { [Name in keyof Tables]: Tables[Name][] | null };

export const backupName = () => `Spring English sao luu ${todayInVietnam()}`;

// Video, ảnh, audio và file bài nộp không nằm trong này, chỉ có tên file
export function backupSheets(backup: Backup) {
  const classes = backup.classes ?? [];
  const members = backup.members ?? [];
  const assignments = backup.assignments ?? [];
  const submissions = backup.submissions ?? [];
  const lessons = backup.lessons ?? [];
  const exercises = backup.exercises ?? [];

  const byId = <T extends { id: string }>(rows: T[]) =>
    new Map(rows.map((row) => [row.id, row]));
  const classNames = new Map(classes.map(({ id, name }) => [id, name]));
  const people = new Map(
    members.map((item) => [item.student_id, item.full_name ?? item.email]),
  );
  const classOf = ({ class_id }: InClass) => classNames.get(class_id);
  const nameOf = ({ student_id }: Student) =>
    people.get(student_id) ?? "Học sinh đã rời lớp";
  const works = byId(assignments);
  const spoken = byId(lessons);
  const units = byId(exercises);
  const sent = byId(submissions);
  const fileNames = (files: StoredFile[]) =>
    files.map(({ name }) => name).join("\n");
  const placeOf = (item: (typeof exercises)[number] | undefined) =>
    item?.unit ? `Unit ${item.unit}` : item?.topic;

  const tab = (name: string, columns: string[], rows: Cell[][] = []) => ({
    name,
    rows: [columns, ...rows],
  });

  return [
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
        item.full_name,
        item.email,
        formatDateTime(item.joined_at),
      ]),
    ),
    tab(
      "Phụ huynh",
      ["Lớp", "Học sinh", "Phụ huynh", "Điện thoại"],
      backup.parents?.map((item) => [
        classOf(item),
        item.student_name,
        item.parent_name,
        item.phone,
      ]),
    ),
    tab(
      "Điểm danh",
      ["Lớp", "Ngày", "Học sinh", "Điểm danh"],
      backup.attendance?.map((item) => [
        classOf(item),
        formatDate(item.held_on),
        nameOf(item),
        attendanceLabel(item),
      ]),
    ),
    tab(
      "Giá mỗi buổi",
      ["Lớp", "Từ tháng", "Giá mỗi buổi"],
      backup.fees?.map((item) => [
        classOf(item),
        formatMonth(item.from_month.slice(0, 7)),
        item.price_per_session,
      ]),
    ),
    tab(
      "Học phí đã đóng",
      ["Lớp", "Học sinh", "Kỳ", "Số tiền", "Ngày đóng", "Ngày báo phụ huynh"],
      [
        ...(backup.payments ?? []).map((item) => [
          classOf(item),
          nameOf(item),
          `Tháng ${formatMonth(item.month.slice(0, 7))}`,
          item.amount,
          formatDateTime(item.paid_at),
        ]),
        ...(backup.notices ?? []).map((item) => [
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
        formatAnswerKey(item.questions, item.key ?? []),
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
      backup.versions?.map((item) => {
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
      backup.comments?.map((item) => {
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
      backup.tests?.map((item) => [
        classOf(item),
        item.title,
        formatDate(item.held_on),
        nameOf(item),
        ...testColumns.map((skill) => item[skill]),
      ]),
    ),
    tab(
      "Nhận xét báo cáo",
      ["Lớp", "Học sinh", "Báo cáo số", "Nhận xét"],
      backup.reports?.map((item) => [
        classOf(item),
        nameOf(item),
        item.period,
        item.comment,
      ]),
    ),
    tab(
      "Từ vựng",
      ["Lớp", "Bộ từ", "Từ", "Phiên âm", "Nghĩa", "Ví dụ"],
      backup.sets?.flatMap((item) =>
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
          item.key ?? [],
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
      backup.unit_results?.map((item) => {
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
      backup.announcements?.map((item) => [
        classOf(item),
        formatDateTime(item.created_at),
        item.content,
      ]),
    ),
    tab(
      "Tài liệu",
      ["Lớp", "Ngày", "Tên", "Link", "Tên file"],
      backup.documents?.map((item) => [
        classOf(item),
        formatDateTime(item.created_at),
        item.title,
        item.link,
        fileNames(item.files),
      ]),
    ),
  ];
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
