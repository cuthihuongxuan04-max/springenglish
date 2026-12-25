import { formatDate } from "@/lib/dates";
import { formatScore, type Point } from "@/lib/progress";

const WIDTH = 240;
const HEIGHT = 100;
const LEFT = 22;
const RIGHT = 12;
const TOP = 10;
const BOTTOM = 10;

export default function SkillChart({
  name,
  points,
}: {
  name: string;
  points: Point[];
}) {
  const x = (index: number) =>
    points.length === 1
      ? (LEFT + WIDTH - RIGHT) / 2
      : LEFT + (index * (WIDTH - LEFT - RIGHT)) / (points.length - 1);
  const y = (score: number) =>
    TOP + ((10 - score) * (HEIGHT - TOP - BOTTOM)) / 10;
  const last = points[points.length - 1];

  return (
    <figure className="min-w-0 rounded-xl bg-background px-4 py-3">
      <figcaption className="flex justify-between gap-2 text-sm">
        <span className="font-medium">{name}</span>
        <span className="text-foreground/70">
          {last ? `Gần nhất ${formatScore(last.score)}` : "Chưa có điểm"}
        </span>
      </figcaption>
      {last && (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="mt-2 w-full text-accent-dark"
          role="img"
          aria-label={`Điểm ${name}: ${points
            .map((p) => `${formatDate(p.day)} được ${formatScore(p.score)}`)
            .join(", ")}`}
        >
          {[0, 5, 10].map((score) => (
            <g key={score}>
              <line
                x1={LEFT}
                x2={WIDTH - RIGHT}
                y1={y(score)}
                y2={y(score)}
                stroke="currentColor"
                strokeOpacity={0.2}
              />
              <text
                x={LEFT - 6}
                y={y(score) + 4}
                textAnchor="end"
                fontSize={11}
                className="fill-foreground/70"
              >
                {score}
              </text>
            </g>
          ))}
          <polyline
            points={points.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {points.map((point, index) => (
            <circle
              key={index}
              cx={x(index)}
              cy={y(point.score)}
              r={4}
              fill="currentColor"
            >
              <title>
                {`${point.label}, ${formatDate(point.day)}: ${formatScore(point.score)}`}
              </title>
            </circle>
          ))}
        </svg>
      )}
    </figure>
  );
}
