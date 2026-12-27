import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate } from "@/lib/dates";
import {
  isUnfinished,
  skillLabels,
  type HomeworkState,
  type SubmissionSummary,
} from "@/lib/homework";

export const SESSIONS_PER_REPORT = 10;
// Bài dưới mức điểm này thì học sinh nên xem lại
export const REVIEW_BELOW = 7;
export const testSkills = [
  "listening",
  "speaking",
  "reading",
  "writing",
  "vocabulary",
] as const;
export type TestSkill = (typeof testSkills)[number];

type TestScores = { student_id: string } & Record<TestSkill, number | null>;

export type ClassData = {
  members: { student_id: string; joined_at: string }[];
  sessions: {
    held_on: string;
    attendance: { student_id: string; present: boolean; excused: boolean }[];
  }[];
  assignments: {
    id: string;
    title: string;
    skill: string;
    stage: string;
    due_at: string;
    homework_warnings: {
      student_id: string;
      number: number;
      sent_at: string | null;
    }[];
    submissions: {
      student_id: string;
      submitted_at: string;
      score: number | null;
      graded_at: string | null;
      returned_at: string | null;
      homework_state: HomeworkState;
      // Bài gồm cả nghe và đọc thì có điểm riêng từng kỹ năng
      skill_scores: Partial<Record<TestSkill, number>> | null;
    }[];
  }[];
  tests: {
    id: string;
    title: string;
    held_on: string;
    mini_test_scores: TestScores[];
  }[];
  comments: { student_id: string; period: number; comment: string }[];
};

// Quyền xem do database quyết định: giáo viên thấy cả lớp, học sinh chỉ thấy của mình
export async function loadClassData(
  supabase: SupabaseClient,
  classId: string,
): Promise<ClassData | null> {
  const [members, sessions, assignments, tests, comments] = await Promise.all([
    supabase
      .from("class_members")
      .select("student_id, joined_at")
      .eq("class_id", classId),
    supabase
      .from("class_sessions")
      .select("held_on, attendance(student_id, present, excused)")
      .eq("class_id", classId)
      .order("held_on")
      .overrideTypes<ClassData["sessions"], { merge: false }>(),
    supabase
      .from("assignments")
      .select(
        "id, title, skill, stage, due_at, submissions(student_id, submitted_at, score, graded_at, returned_at, homework_state, skill_scores), homework_warnings(student_id, number, sent_at)",
      )
      .eq("class_id", classId)
      .order("due_at")
      .overrideTypes<ClassData["assignments"], { merge: false }>(),
    supabase
      .from("mini_tests")
      .select(
        "id, title, held_on, mini_test_scores(student_id, listening, speaking, reading, writing, vocabulary)",
      )
      .eq("class_id", classId)
      .order("held_on")
      .overrideTypes<ClassData["tests"], { merge: false }>(),
    supabase
      .from("report_comments")
      .select("student_id, period, comment")
      .eq("class_id", classId),
  ]);
  if (
    members.error ||
    sessions.error ||
    assignments.error ||
    tests.error ||
    comments.error
  ) {
    return null;
  }
  return {
    members: members.data,
    sessions: sessions.data,
    assignments: assignments.data,
    tests: tests.data,
    comments: comments.data,
  };
}

export type Homework = {
  id: string;
  title: string;
  skill: string;
  stage: string;
  dueAt: string;
  day: string;
  state: "submitted" | "late" | "missing" | "open";
  score: number | null;
  skillScores: Partial<Record<TestSkill, number>> | null;
  submission: SubmissionSummary | null;
  // Email cảnh báo đã gửi cho em về bài này
  warning: { number: number; sentAt: string } | null;
};

export type Test = {
  id: string;
  title: string;
  day: string;
  scores: Record<TestSkill, number | null>;
  average: number;
};

export type Point = { day: string; label: string; score: number };

export type Stats = {
  homeworkTotal: number;
  homeworkSubmitted: number;
  homeworkLate: number;
  missingTitles: string[];
  homeworkAverage: number | null;
  testAverage: number | null;
  skillAverages: Partial<Record<TestSkill, number>>;
};

export type Report = Stats & {
  period: number;
  from: string;
  to: string;
  present: number;
  // Tất cả buổi vắng, trong đó có excused buổi có phép
  absent: number;
  excused: number;
  autoComment: string;
  editedComment: string | null;
};

export type StudentProgress = {
  sessionCount: number;
  sessionsToNextReport: number;
  homework: Homework[];
  missing: Homework[];
  toReview: Homework[];
  tests: Test[];
  points: Record<TestSkill, Point[]>;
  overall: Stats;
  reports: Report[];
};

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

// Làm tròn trước khi so sánh, để nhận xét khớp với con số đang hiện
function round(value: number) {
  return Math.round(value * 10) / 10;
}

export function formatScore(value: number) {
  return round(value).toLocaleString("vi-VN");
}

function dayInVietnam(timestamp: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(timestamp));
}

function skillPoints(homework: Homework[], tests: Test[], skill: TestSkill) {
  const points: Point[] = [];
  for (const item of homework) {
    const score =
      item.skill === skill ? item.score : (item.skillScores?.[skill] ?? null);
    if (score !== null) {
      points.push({ day: item.day, label: item.title, score });
    }
  }
  for (const test of tests) {
    const score = test.scores[skill];
    if (score !== null) {
      points.push({ day: test.day, label: test.title, score });
    }
  }
  return points.sort((a, b) => a.day.localeCompare(b.day));
}

function statsOf(homework: Homework[], tests: Test[]): Stats {
  const counted = homework.filter((item) => item.state !== "open");
  const skillAverages: Stats["skillAverages"] = {};
  for (const skill of testSkills) {
    const value = average(
      skillPoints(homework, tests, skill).map((point) => point.score),
    );
    if (value !== null) skillAverages[skill] = value;
  }
  return {
    homeworkTotal: counted.length,
    homeworkSubmitted: counted.filter((item) => item.state !== "missing")
      .length,
    homeworkLate: counted.filter((item) => item.state === "late").length,
    missingTitles: counted
      .filter((item) => item.state === "missing")
      .map((item) =>
        item.submission ? `${item.title} (chưa làm xong)` : item.title,
      ),
    homeworkAverage: average(
      homework.flatMap((item) => (item.score === null ? [] : [item.score])),
    ),
    testAverage: average(tests.map((test) => test.average)),
    skillAverages,
  };
}

export const COMMENT_STAR = "⭐";

// Gợi ý theo mức điểm của kỹ năng: dưới 5, từ 5 đến dưới 6,5, từ 6,5 đến dưới 8, từ 8 trở lên
const practiceTips: Record<TestSkill, [string, string, string, string]> = {
  listening: [
    "nghe lại bài trên lớp mỗi ngày 10 phút, vừa nghe vừa nhìn lời thoại, rồi học thuộc từ mới của bài",
    "nghe từng câu ngắn và chép chính tả, sau đó so với lời thoại để tìm từ hay nghe sót",
    "luyện nhại theo người nói (shadowing) và gạch từ khóa trong câu hỏi trước khi nghe",
    "nghe thêm bài dài hơn hoặc nhanh hơn để nâng mức",
  ],
  speaking: [
    "đọc to từ mới và câu mẫu mỗi ngày, chú ý âm cuối, chưa cần nói nhanh",
    "đọc to theo bài nghe và ghi âm lại để tự sửa phát âm",
    "tập trả lời mỗi câu hỏi bằng 2 đến 3 câu, có thêm lý do hoặc ví dụ",
    "nói về một chủ đề trong 1 đến 2 phút không nhìn giấy",
  ],
  reading: [
    "học lại từ vựng của bài và đọc các đoạn ngắn, dịch ý chính từng câu",
    "đọc câu hỏi trước, gạch từ khóa rồi tìm câu chứa đáp án trong bài",
    "tập đọc có bấm giờ và ghi lại các từ đồng nghĩa giữa câu hỏi và bài đọc",
    "đọc thêm bài dài hơn hoặc khó hơn để nâng mức",
  ],
  writing: [
    "ôn lại cấu trúc câu cơ bản và viết 5 câu đơn đúng ngữ pháp mỗi ngày",
    "viết đoạn ngắn mỗi tuần và viết lại các câu sai sau khi được sửa",
    "dùng thêm từ nối và câu phức, đọc lại bài để tự sửa lỗi trước khi nộp",
    "thử viết bài dài hơn, dùng từ vựng phong phú hơn",
  ],
  vocabulary: [
    "học lại từ mới của bài, mỗi ngày 5 từ, đọc to và viết lại từng từ",
    "ôn từ cũ cách ngày bằng thẻ từ và đặt một câu với mỗi từ",
    "học từ theo cụm và theo họ từ, chú ý chính tả và trọng âm",
    "học thêm từ đồng nghĩa, trái nghĩa và dùng từ mới khi nói, viết",
  ],
};

function levelOf(value: number) {
  return value >= 8 ? 3 : value >= 6.5 ? 2 : value >= 5 ? 1 : 0;
}

// Chênh lệch nhỏ hơn mức này coi như giữ nguyên
const STEADY_WITHIN = 0.3;

// "Nguyễn Minh Anh" gọi là "Minh Anh", "Trần Thị Mai" gọi là "Mai"
export function shortName(fullName: string | null | undefined) {
  if (!fullName || fullName.includes("@")) return "Em";
  const words = fullName.trim().split(/\s+/);
  if (words.length < 3) return words[words.length - 1] || "Em";
  const [middle, first] = words.slice(-2);
  return /^(văn|thị)$/i.test(middle) ? first : `${middle} ${first}`;
}

// Số liệu đặt trong ngoặc, đứng sau lời nhận xét
function scoreNumbers(current: number, previous: number | null | undefined) {
  const now = `${formatScore(current)}/10`;
  if (previous === null || previous === undefined) {
    return `(điểm trung bình ${now})`;
  }
  const difference = round(round(current) - round(previous));
  if (difference === 0) return `(điểm trung bình ${now}, bằng giai đoạn trước)`;
  return `(điểm trung bình ${difference > 0 ? "tăng" : "giảm"} từ ${formatScore(previous)} ${difference > 0 ? "lên" : "xuống"} ${now})`;
}

function skillRemark(
  name: string,
  skill: TestSkill,
  current: number,
  previous: number | undefined,
) {
  const label = skillLabels[skill].toLowerCase();
  const subject = skill === "vocabulary" ? `phần ${label}` : `kỹ năng ${label}`;
  const level = levelOf(round(current));
  const difference =
    previous === undefined ? null : round(round(current) - round(previous));

  if (difference === null) {
    return [
      `${name} còn yếu ${subject}, cần cố gắng nhiều hơn`,
      `${name} đạt yêu cầu ở ${subject}`,
      `${name} học khá ${subject}`,
      `${name} học tốt ${subject}`,
    ][level];
  }
  if (difference >= STEADY_WITHIN) {
    return (
      `${name} có tiến bộ${difference >= 1 ? " rõ" : ""} trong ${subject}` +
      [" nhưng vẫn cần cố gắng thêm", "", "", " và đang ở mức tốt"][level]
    );
  }
  if (difference <= -STEADY_WITHIN) {
    return (
      `${name} giảm sút${difference <= -1 ? " nhiều" : " nhẹ"} ở ${subject}` +
      [
        ", cần cố gắng nhiều hơn",
        ", cần ôn lại",
        " nhưng vẫn ở mức khá",
        " nhưng vẫn ở mức tốt",
      ][level]
    );
  }
  return [
    `${name} chưa có tiến bộ ở ${subject}, cần cố gắng nhiều hơn`,
    `${name} giữ mức đạt yêu cầu ở ${subject}`,
    `${name} giữ vững mức khá ở ${subject}`,
    `${name} giữ vững mức tốt ở ${subject}`,
  ][level];
}

function attendanceLine(
  name: string,
  { present, absent, excused }: Pick<Report, "present" | "absent" | "excused">,
) {
  const total = present + absent;
  if (absent === 0) {
    return `${name} đi học rất đều (có mặt ${present}/${total} buổi). Gợi ý: tiếp tục giữ thói quen đi học đều.`;
  }
  const allowed =
    excused === 0
      ? ""
      : excused === absent
        ? " có phép"
        : `, trong đó ${excused} buổi có phép`;
  const numbers = `(có mặt ${present}/${total} buổi, vắng ${absent} buổi${allowed})`;
  return absent >= 3
    ? `${name} nghỉ học nhiều ${numbers}. Gợi ý: cần đi học đều hơn, và học bù nội dung các buổi đã vắng.`
    : `${name} đi học khá đều ${numbers}. Gợi ý: xem lại nội dung buổi đã vắng để không bị hổng bài.`;
}

// Nhận xét có giới hạn độ dài nên chỉ kể tên vài bài đầu
const MAX_TITLES = 5;

export function listTitles(titles: string[]) {
  const shown = titles.slice(0, MAX_TITLES).map((title) => `"${title}"`);
  const rest = titles.length - shown.length;
  return shown.join(", ") + (rest > 0 ? ` và ${rest} bài khác` : "");
}

function homeworkLine(name: string, stats: Stats, previous?: Stats) {
  const { homeworkTotal, homeworkSubmitted, homeworkLate, homeworkAverage } =
    stats;
  if (homeworkTotal === 0) return "giai đoạn này chưa có bài tập đến hạn.";

  const missing = homeworkTotal - homeworkSubmitted;
  const remark =
    homeworkSubmitted === 0
      ? "chưa nộp bài tập nào"
      : missing * 2 >= homeworkTotal
        ? "còn thiếu nhiều bài tập"
        : missing > 0
          ? "chưa làm đủ bài tập"
          : homeworkLate > 0
            ? "làm đủ bài tập nhưng còn nộp muộn"
            : "chăm chỉ, làm đủ bài tập và nộp đúng hạn";
  const numbers = [
    `nộp ${homeworkSubmitted}/${homeworkTotal} bài`,
    ...(homeworkLate > 0 ? [`muộn ${homeworkLate} bài`] : []),
  ].join(", ");
  let line = `${name} ${remark} (${numbers}).`;
  if (missing > 0) line += ` Còn thiếu: ${listTitles(stats.missingTitles)}.`;

  if (homeworkAverage !== null) {
    const before = previous?.homeworkAverage;
    const difference =
      before === null || before === undefined
        ? 0
        : round(round(homeworkAverage) - round(before));
    const quality =
      difference >= STEADY_WITHIN
        ? "Chất lượng bài làm tốt lên"
        : difference <= -STEADY_WITHIN
          ? "Chất lượng bài làm giảm"
          : [
              "Bài làm còn sai nhiều",
              "Bài làm đạt yêu cầu",
              "Bài làm khá",
              "Bài làm tốt",
            ][levelOf(round(homeworkAverage))];
    line += ` ${quality} ${scoreNumbers(homeworkAverage, before)}.`;
  }

  const tips: string[] = [];
  if (missing > 0) tips.push("làm bù các bài còn thiếu");
  if (homeworkLate > 0) tips.push("làm bài sớm hơn để nộp đúng hạn");
  if (homeworkAverage !== null && round(homeworkAverage) < REVIEW_BELOW) {
    tips.push(`sửa lại các câu sai trong những bài dưới ${REVIEW_BELOW} điểm`);
  }
  if (tips.length === 0) tips.push("tiếp tục giữ nề nếp làm bài như hiện nay");
  return `${line} Gợi ý: ${tips.join("; ")}.`;
}

// Mỗi mục một dòng, bắt đầu bằng ngôi sao: lời nhận xét, số liệu, rồi gợi ý
export function writeComment(
  name: string,
  report: Omit<Report, "autoComment" | "editedComment">,
  previous?: Stats,
) {
  const lines = [
    `Điểm danh: ${attendanceLine(name, report)}`,
    `BTVN: ${homeworkLine(name, report, previous)}`,
    ...testSkills.map((skill) => {
      const score = report.skillAverages[skill];
      if (score === undefined) {
        return `${skillLabels[skill]}: chưa có điểm trong giai đoạn này.`;
      }
      const before = previous?.skillAverages[skill];
      const tip = practiceTips[skill][levelOf(round(score))];
      return `${skillLabels[skill]}: ${skillRemark(name, skill, score, before)} ${scoreNumbers(score, before)}. Gợi ý: ${tip}.`;
    }),
  ];
  return lines.map((line) => `${COMMENT_STAR} ${line}`).join("\n");
}

export function studentProgress(
  data: ClassData,
  studentId: string,
  fullName: string | null | undefined,
  now = new Date(),
): StudentProgress {
  const own = <T extends { student_id: string }>(rows: T[]) =>
    rows.find((row) => row.student_id === studentId);

  // Buổi "Không tính" không có dòng điểm danh nên không đếm; buổi vắng vẫn đếm, kể cả có phép
  const sessions = data.sessions
    .flatMap((session) => {
      const record = own(session.attendance);
      return record ? [{ day: session.held_on, ...record }] : [];
    })
    .sort((a, b) => a.day.localeCompare(b.day));

  // Tính từ buổi học đầu tiên, chưa học buổi nào thì từ ngày vào lớp
  const joinedAt = own(data.members)?.joined_at;
  const startDay = sessions[0]?.day ?? (joinedAt ? dayInVietnam(joinedAt) : "");

  const homework = data.assignments
    .map((item): Homework => {
      const submission = own(item.submissions) ?? null;
      const warning = own(item.homework_warnings);
      const due = new Date(item.due_at);
      return {
        id: item.id,
        title: item.title,
        skill: item.skill,
        stage: item.stage,
        dueAt: item.due_at,
        day: dayInVietnam(item.due_at),
        // Bài nghe dưới 70% chưa điền lại script, chưa xem hết lời giải thì chưa tính
        state: submission
          ? isUnfinished(submission)
            ? submission.homework_state === "overdue"
              ? "missing"
              : "open"
            : submission.homework_state === "late"
              ? "late"
              : "submitted"
          : due < now
            ? "missing"
            : "open",
        score: submission?.graded_at ? submission.score : null,
        skillScores: submission?.graded_at ? submission.skill_scores : null,
        submission,
        warning: warning?.sent_at
          ? { number: warning.number, sentAt: warning.sent_at }
          : null,
      };
    })
    // Bài đã hết hạn trước khi em bắt đầu học thì không tính là thiếu
    .filter((item) => item.submission || item.day >= startDay);

  const tests = data.tests.flatMap((item): Test[] => {
    const row = own(item.mini_test_scores);
    if (!row) return [];
    const scores = Object.fromEntries(
      testSkills.map((skill) => [skill, row[skill]]),
    ) as Test["scores"];
    const value = average(
      Object.values(scores).filter((score) => score !== null),
    );
    return value === null
      ? []
      : [
          {
            id: item.id,
            title: item.title,
            day: item.held_on,
            scores,
            average: value,
          },
        ];
  });

  const reports: Report[] = [];
  for (
    let end = SESSIONS_PER_REPORT;
    end <= sessions.length;
    end += SESSIONS_PER_REPORT
  ) {
    const period = end / SESSIONS_PER_REPORT;
    const chunk = sessions.slice(end - SESSIONS_PER_REPORT, end);
    const to = chunk[chunk.length - 1].day;
    // Bài và test nằm giữa hai lần báo cáo được tính vào lần sau
    const after = reports[reports.length - 1]?.to ?? "";
    const inPeriod = (item: { day: string }) =>
      item.day > after && item.day <= to;
    const present = chunk.filter((session) => session.present).length;
    const base = {
      ...statsOf(homework.filter(inPeriod), tests.filter(inPeriod)),
      period,
      from: chunk[0].day,
      to,
      present,
      absent: chunk.length - present,
      excused: chunk.filter((session) => session.excused).length,
    };
    reports.push({
      ...base,
      autoComment: writeComment(
        shortName(fullName),
        base,
        reports[reports.length - 1],
      ),
      editedComment:
        data.comments.find(
          (item) => item.student_id === studentId && item.period === period,
        )?.comment ?? null,
    });
  }

  return {
    sessionCount: sessions.length,
    sessionsToNextReport:
      SESSIONS_PER_REPORT - (sessions.length % SESSIONS_PER_REPORT),
    homework,
    missing: homework.filter((item) => item.state === "missing"),
    // Điểm thấp nhất xếp trước
    toReview: homework
      .filter((item) => item.score !== null && item.score < REVIEW_BELOW)
      .sort((a, b) => a.score! - b.score!),
    tests,
    points: Object.fromEntries(
      testSkills.map((skill) => [skill, skillPoints(homework, tests, skill)]),
    ) as StudentProgress["points"],
    overall: statsOf(homework, tests),
    reports,
  };
}

// Phần trăm bài đã nộp, null khi chưa có bài nào để tính
export function completionPercent(
  stats: Pick<Stats, "homeworkTotal" | "homeworkSubmitted">,
) {
  return stats.homeworkTotal === 0
    ? null
    : Math.round((stats.homeworkSubmitted / stats.homeworkTotal) * 100);
}

// Cả lớp: gộp bài và điểm của mọi học sinh, bài nào cũng tính ngang nhau
export function classStats(students: StudentProgress[]) {
  const sum = (pick: (stats: Stats) => number) =>
    students.reduce((total, student) => total + pick(student.overall), 0);
  return {
    homeworkTotal: sum((stats) => stats.homeworkTotal),
    homeworkSubmitted: sum((stats) => stats.homeworkSubmitted),
    homeworkAverage: average(
      students.flatMap((student) =>
        student.homework.flatMap((item) => item.score ?? []),
      ),
    ),
    testAverage: average(
      students.flatMap((student) => student.tests.map((test) => test.average)),
    ),
  };
}

export function reportTitle(report: Pick<Report, "period" | "from" | "to">) {
  const last = report.period * SESSIONS_PER_REPORT;
  return `Buổi ${last - SESSIONS_PER_REPORT + 1} đến ${last} (${formatDate(report.from)} đến ${formatDate(report.to)})`;
}
