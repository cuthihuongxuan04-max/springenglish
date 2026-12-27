import { attendanceLabel } from "@/lib/backup";
import { formatDate, toInputTime } from "@/lib/dates";
import { skillLabels, stageLabels, submissionStatus } from "@/lib/homework";
import {
  completionPercent,
  testSkills,
  type ClassData,
  type StudentProgress,
} from "@/lib/progress";
import type { UnitBank } from "@/lib/unit-bank";
import { kinds, type UnitSummary } from "@/lib/units";
import type { Cell, ExcelSheet } from "@/lib/xlsx";

const oneDecimal = (value: number | null) =>
  value === null ? null : Math.round(value * 10) / 10;

// Bảng điểm của lớp IELTS: tổng hợp, từng bài tập, từng bài mini test
export function resultSheets(
  students: { name: string; progress: StudentProgress }[],
  data: ClassData,
): ExcelSheet[] {
  return [
    {
      name: "Tổng hợp",
      rows: [
        [
          "Học sinh",
          "Đã nộp",
          "Tổng số bài",
          "Hoàn thành (%)",
          "Điểm BTVN",
          "Điểm mini test",
          ...testSkills.map((skill) => skillLabels[skill]),
          "Bài còn thiếu",
        ],
        ...students.map(({ name, progress: { overall } }): Cell[] => [
          name,
          overall.homeworkSubmitted,
          overall.homeworkTotal,
          completionPercent(overall),
          oneDecimal(overall.homeworkAverage),
          oneDecimal(overall.testAverage),
          ...testSkills.map((skill) =>
            oneDecimal(overall.skillAverages[skill] ?? null),
          ),
          overall.missingTitles.join("\n"),
        ]),
      ],
    },
    {
      name: "Điểm bài tập",
      rows: [
        [
          "Tên bài",
          "Phần",
          "Kỹ năng",
          "Hạn nộp",
          ...students.map(({ name }) => name),
        ],
        ...data.assignments.map((item): Cell[] => [
          item.title,
          stageLabels[item.stage],
          skillLabels[item.skill],
          formatDate(toInputTime(item.due_at).slice(0, 10)),
          ...students.map(({ progress }) => {
            const own = progress.homework.find(({ id }) => id === item.id);
            return own?.score ?? submissionStatus(item.due_at, own?.submission);
          }),
        ]),
      ],
    },
    {
      name: "Mini test",
      rows: [
        [
          "Tên bài",
          "Ngày",
          "Học sinh",
          ...testSkills.map((skill) => skillLabels[skill]),
          "Trung bình",
        ],
        ...data.tests.flatMap((test) =>
          students.flatMap(({ name, progress }): Cell[][] => {
            const own = progress.tests.find(({ id }) => id === test.id);
            return own
              ? [
                  [
                    test.title,
                    formatDate(test.held_on),
                    name,
                    ...testSkills.map((skill) => own.scores[skill]),
                    oneDecimal(own.average),
                  ],
                ]
              : [];
          }),
        ),
      ],
    },
  ];
}

// Bảng điểm của lớp học theo Unit
export function unitResultSheets(
  students: { id: string; name: string; summary: UnitSummary }[],
  bank: UnitBank,
): ExcelSheet[] {
  const topics = new Map(bank.topics.map(({ id, name }) => [id, name]));
  return [
    {
      name: "Tổng hợp",
      rows: [
        [
          "Học sinh",
          "Điểm trung bình",
          "Đã làm",
          "Tổng số bài",
          "Quá hạn chưa làm",
          "Nộp muộn",
        ],
        ...students.map(({ name, summary }): Cell[] => [
          name,
          oneDecimal(summary.average),
          summary.done,
          summary.total,
          summary.missing.join("\n"),
          summary.late.join("\n"),
        ]),
      ],
    },
    {
      name: "Điểm từng bài",
      rows: [
        ["Unit", "Dạng bài", "Tên bài", ...students.map(({ name }) => name)],
        ...bank.exercises.map((item): Cell[] => [
          item.unit
            ? `Unit ${item.unit}`
            : item.topic_id && topics.get(item.topic_id),
          kinds[item.kind].label,
          item.title,
          ...students.map(
            ({ id }) =>
              item.unit_results.find(({ student_id }) => student_id === id)
                ?.first_score ?? null,
          ),
        ]),
      ],
    },
  ];
}

// Mỗi em một dòng, mỗi buổi một cột
export function attendanceSheet(
  students: { id: string; name: string }[],
  sessions: {
    held_on: string;
    attendance: { student_id: string; present: boolean; excused: boolean }[];
  }[],
): ExcelSheet[] {
  const days = sessions.toSorted((a, b) => a.held_on.localeCompare(b.held_on));
  return [
    {
      name: "Điểm danh",
      rows: [
        [
          "Học sinh",
          "Có mặt",
          "Vắng có phép",
          "Vắng không phép",
          ...days.map(({ held_on }) => formatDate(held_on)),
        ],
        ...students.map(({ id, name }): Cell[] => {
          const records = days.map(({ attendance }) =>
            attendance.find(({ student_id }) => student_id === id),
          );
          const count = (label: string) =>
            records.filter((item) => item && attendanceLabel(item) === label)
              .length;
          return [
            name,
            count("Có mặt"),
            count("Vắng có phép"),
            count("Vắng không phép"),
            ...records.map((item) => item && attendanceLabel(item)),
          ];
        }),
      ],
    },
  ];
}
