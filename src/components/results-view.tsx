import type { ReactNode } from "react";
import Link from "next/link";
import CommentText from "@/components/comment-text";
import DueDate from "@/components/due-date";
import SkillChart from "@/components/skill-chart";
import { formatDate } from "@/lib/dates";
import {
  formatDateTime,
  skillLabels,
  stageLabels,
  submissionStatus,
} from "@/lib/homework";
import {
  formatScore,
  reportTitle,
  REVIEW_BELOW,
  SESSIONS_PER_REPORT,
  testSkills,
  type Homework,
  type Report,
  type StudentProgress,
} from "@/lib/progress";

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-background px-4 py-3">
      <dt className="text-sm text-foreground/70">{label}</dt>
      <dd className="text-lg font-medium">{value}</dd>
    </div>
  );
}

function scoreOrDash(value: number | null | undefined) {
  return value === null || value === undefined ? "Chưa có" : formatScore(value);
}

function HomeworkList({ items, path }: { items: Homework[]; path: string }) {
  return (
    <ul className="flex flex-col divide-y divide-accent-dark/10 text-sm">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={`${path}/${item.id}`}
            className="flex flex-wrap justify-between gap-x-4 py-3"
          >
            <span className="min-w-0 break-words">
              <span className="block font-medium">{item.title}</span>
              <span className="text-foreground/70">
                {stageLabels[item.stage]}, {skillLabels[item.skill]}
              </span>
              <DueDate dueAt={item.dueAt} />
              {item.warning && (
                <span className="block text-foreground/70">
                  Đã gửi email cảnh báo lần {item.warning.number},{" "}
                  {formatDateTime(item.warning.sentAt)}
                </span>
              )}
            </span>
            <span
              className={
                item.state === "missing" ? "text-red-600" : "text-accent-dark"
              }
            >
              {submissionStatus(item.dueAt, item.submission)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ResultsView({
  progress,
  homeworkPath,
  renderCommentEditor,
}: {
  progress: StudentProgress;
  homeworkPath: string;
  renderCommentEditor?: (report: Report) => ReactNode;
}) {
  const { overall, reports, tests, homework, missing, toReview, points } =
    progress;

  return (
    <>
      {missing.length > 0 ? (
        <section className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-4 pt-4">
          <h2 className="mb-1 font-medium text-red-700">
            Bài tập còn thiếu ({missing.length})
          </h2>
          <HomeworkList items={missing} path={homeworkPath} />
        </section>
      ) : (
        overall.homeworkTotal > 0 && (
          <p className="mb-8 rounded-2xl bg-background px-4 py-3 text-accent-dark">
            Không thiếu bài tập nào.
          </p>
        )
      )}

      <section>
        <h2 className="mb-2 font-medium">
          Báo cáo sau mỗi {SESSIONS_PER_REPORT} buổi
        </h2>
        <p className="mb-3 text-sm text-foreground/70">
          Đã học {progress.sessionCount} buổi, còn{" "}
          {progress.sessionsToNextReport} buổi nữa là có báo cáo{" "}
          {reports.length === 0 ? "đầu tiên" : "tiếp theo"}.
        </p>
        <div className="flex flex-col gap-3">
          {[...reports].reverse().map((report) => (
            <article
              key={report.period}
              className="rounded-2xl border border-accent-dark/20 px-4 py-4"
            >
              <h3 className="mb-3 font-medium text-accent-dark">
                {reportTitle(report)}
              </h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Tile
                  label="Có mặt"
                  value={`${report.present}/${SESSIONS_PER_REPORT}`}
                />
                <Tile
                  label="BTVN đã nộp"
                  value={`${report.homeworkSubmitted}/${report.homeworkTotal}`}
                />
                <Tile
                  label="Điểm BTVN"
                  value={scoreOrDash(report.homeworkAverage)}
                />
                <Tile
                  label="Mini test"
                  value={scoreOrDash(report.testAverage)}
                />
              </dl>
              <p className="mt-3 text-sm text-foreground/70">
                {testSkills
                  .map(
                    (skill) =>
                      `${skillLabels[skill]}: ${scoreOrDash(report.skillAverages[skill]).toLowerCase()}`
                  )
                  .join(", ")}
              </p>
              <h4 className="mb-2 mt-4 text-sm font-medium">Nhận xét</h4>
              <CommentText text={report.editedComment ?? report.autoComment} />
              {renderCommentEditor?.(report)}
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-1 font-medium">Bài cần xem lại ({toReview.length})</h2>
        <p className="mb-2 text-sm text-foreground/70">
          Gồm các bài dưới {REVIEW_BELOW} điểm.
        </p>
        <HomeworkList items={toReview} path={homeworkPath} />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 font-medium">Cả khóa</h2>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Tile
            label="BTVN đã nộp"
            value={`${overall.homeworkSubmitted}/${overall.homeworkTotal}`}
          />
          <Tile
            label="Điểm BTVN trung bình"
            value={scoreOrDash(overall.homeworkAverage)}
          />
          <Tile
            label="Mini test trung bình"
            value={scoreOrDash(overall.testAverage)}
          />
        </dl>
      </section>

      <section className="mt-8">
        <h2 className="mb-1 font-medium">Tiến bộ từng kỹ năng</h2>
        <p className="mb-3 text-sm text-foreground/70">
          Gồm điểm BTVN và mini test theo thời gian.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {testSkills.map((skill) => (
            <SkillChart
              key={skill}
              name={skillLabels[skill]}
              points={points[skill]}
            />
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-2 font-medium">Mini test</h2>
        {tests.length === 0 ? (
          <p className="text-sm text-foreground/70">Chưa có điểm mini test.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-lg text-left text-sm">
              <thead className="text-foreground/70">
                <tr>
                  <th className="py-2 pr-3 font-normal">Bài</th>
                  {testSkills.map((skill) => (
                    <th key={skill} className="py-2 pr-3 font-normal">
                      {skillLabels[skill]}
                    </th>
                  ))}
                  <th className="py-2 font-normal">Trung bình</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-accent-dark/10">
                {tests.map((test) => (
                  <tr key={test.id}>
                    <td className="py-2 pr-3">
                      {test.title}
                      <span className="block text-foreground/70">
                        {formatDate(test.day)}
                      </span>
                    </td>
                    {testSkills.map((skill) => {
                      const score = test.scores[skill];
                      return (
                        <td key={skill} className="py-2 pr-3">
                          {score === null ? "" : formatScore(score)}
                        </td>
                      );
                    })}
                    <td className="py-2 font-medium">
                      {formatScore(test.average)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-2 font-medium">Bài tập về nhà</h2>
        {homework.length === 0 && (
          <p className="text-sm text-foreground/70">Chưa có bài tập nào.</p>
        )}
        <HomeworkList items={homework} path={homeworkPath} />
      </section>
    </>
  );
}
