import { useQuery } from "@tanstack/react-query";
import { LineChart } from "lucide-react";
import { useState } from "react";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { PlatformRevenueSummary } from "@/components/superadmin/platform-revenue-summary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/data-states";
import {
  fetchAllSchools,
  type GrowthRange,
  IncompleteSchoolListError,
  limitGrowthRange,
  maximumSchoolsForHistory,
  monthlySchoolGrowth,
  type SchoolGrowthPoint,
} from "@/lib/platform-growth";

const ranges: readonly { value: GrowthRange; label: string }[] = [
  { value: "6", label: "6 months" },
  { value: "12", label: "12 months" },
  { value: "all", label: "All time" },
];

const count = new Intl.NumberFormat("en-GB");

export { revenueSourceMessage } from "@/components/superadmin/platform-revenue-summary";

function niceMaximum(value: number): number {
  if (value <= 4) return Math.max(value, 1);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((size) => value / size <= 5);
  const size = step ?? 10 * magnitude;
  return Math.ceil(value / size) * size;
}

function GrowthChart({ points }: { points: readonly SchoolGrowthPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const width = 640;
  const height = 260;
  const left = 44;
  const right = 16;
  const top = 16;
  const bottom = 40;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maximum = niceMaximum(Math.max(...points.map((point) => point.total)));
  const tickCount = Math.min(maximum, 4);
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => (maximum / tickCount) * index);
  const xFor = (index: number) =>
    points.length === 1 ? left + plotWidth / 2 : left + (plotWidth * index) / (points.length - 1);
  const yFor = (value: number) => top + plotHeight - (plotHeight * value) / maximum;
  const path = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${xFor(index)},${yFor(point.total)}`)
    .join(" ");
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  const activePoint = active === null ? null : points[active];
  const slot = points.length > 1 ? plotWidth / (points.length - 1) : plotWidth;

  return (
    <div className="relative">
      <svg
        aria-label="Schools registered over time"
        className="h-auto w-full overflow-visible"
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className="stroke-border"
              strokeDasharray="3 3"
              x1={left}
              x2={width - right}
              y1={yFor(tick)}
              y2={yFor(tick)}
            />
            <text
              className="fill-muted-foreground text-[11px]"
              dominantBaseline="middle"
              textAnchor="end"
              x={left - 8}
              y={yFor(tick)}
            >
              {count.format(Math.round(tick))}
            </text>
          </g>
        ))}
        {points.map((point, index) =>
          index % labelEvery === 0 || index === points.length - 1 ? (
            <text
              className="fill-muted-foreground text-[11px]"
              key={point.month}
              textAnchor="middle"
              x={xFor(index)}
              y={height - bottom + 18}
            >
              {point.label}
            </text>
          ) : null,
        )}
        <text
          className="fill-muted-foreground text-[11px]"
          textAnchor="middle"
          transform={`translate(12 ${top + plotHeight / 2}) rotate(-90)`}
        >
          Schools
        </text>
        <path className="fill-none stroke-primary" d={path} strokeWidth={2.5} />
        {points.map((point, index) => (
          <circle
            className={index === active ? "fill-primary" : "fill-background stroke-primary"}
            cx={xFor(index)}
            cy={yFor(point.total)}
            key={point.month}
            r={index === active ? 5 : 3.5}
            strokeWidth={2}
          />
        ))}
        {points.map((point, index) => (
          // biome-ignore lint/a11y/useSemanticElements: an SVG region has no semantic equivalent.
          <rect
            aria-label={`${point.label}: ${count.format(point.total)} schools registered in total, ${count.format(point.added)} new`}
            className="cursor-pointer fill-transparent outline-none focus-visible:stroke-ring"
            height={plotHeight}
            key={point.month}
            onBlur={() => setActive(null)}
            onFocus={() => setActive(index)}
            onMouseEnter={() => setActive(index)}
            onMouseLeave={() => setActive(null)}
            role="button"
            tabIndex={0}
            width={slot}
            x={xFor(index) - slot / 2}
            y={top}
          />
        ))}
      </svg>
      {activePoint && active !== null ? (
        <div
          className="pointer-events-none absolute top-2 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
          role="status"
          style={{ left: `${(xFor(active) / width) * 100}%` }}
        >
          <p className="font-semibold">{activePoint.label}</p>
          <p className="text-muted-foreground">
            {count.format(activePoint.total)} schools registered
          </p>
          <p className="text-muted-foreground">{count.format(activePoint.added)} new this month</p>
        </div>
      ) : null}
      <table className="sr-only">
        <caption>Schools registered by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Registered in total</th>
            <th scope="col">New</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.month}>
              <th scope="row">{point.label}</th>
              <td>{point.total}</td>
              <td>{point.added}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Platform performance: school registrations over time from real creation dates, and revenue,
 * which has no verified source. Reading every school needs Schools access.
 */
export function PlatformPerformanceChart({
  canReadSchools,
  canReadRevenue,
}: {
  canReadSchools: boolean;
  canReadRevenue: boolean;
}) {
  const [range, setRange] = useState<GrowthRange>("12");
  const schools = useQuery({
    queryKey: ["platform-schools", "all-for-growth"],
    queryFn: ({ signal }) => fetchAllSchools(signal),
    enabled: canReadSchools,
    retry: false,
  });
  const allPoints = schools.data
    ? monthlySchoolGrowth(schools.data.map((school) => school.createdAt))
    : [];
  const points = limitGrowthRange(allPoints, range);

  return (
    <section aria-labelledby="platform-performance-heading">
      <Card className="shadow-none">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <LineChart aria-hidden="true" className="size-[18px]" />
            </span>
            <div>
              <h2 className="text-base font-semibold" id="platform-performance-heading">
                Platform performance
              </h2>
              <p className="text-xs text-muted-foreground">
                Cumulative school registrations by month, from each school's creation date.
              </p>
            </div>
          </div>
          {canReadSchools && allPoints.length > 0 ? (
            <fieldset className="flex rounded-lg border p-0.5">
              <legend className="sr-only">Time range</legend>
              {ranges.map((option) => (
                <Button
                  aria-pressed={range === option.value}
                  className="h-8 px-3 text-xs"
                  key={option.value}
                  onClick={() => setRange(option.value)}
                  size="sm"
                  variant={range === option.value ? "secondary" : "ghost"}
                >
                  {option.label}
                </Button>
              ))}
            </fieldset>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <ul aria-label="Chart legend" className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-0.5 w-6 rounded bg-primary" />
              Schools registered (cumulative)
            </li>
            <li className="flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className="w-6 border-t-2 border-dashed border-muted-foreground/60"
              />
              Revenue: recorded payments, below
            </li>
          </ul>

          {!canReadSchools ? (
            <EmptyState
              description="School registration history needs Schools access, which your platform role does not have."
              title="School growth unavailable"
            />
          ) : schools.isPending ? (
            <LoadingState message="Loading school registration history..." />
          ) : schools.error instanceof IncompleteSchoolListError ? (
            schools.error.reason === "too-many" ? (
              <EmptyState
                description={`There are more than ${count.format(maximumSchoolsForHistory)} schools, so the history is not built in the browser. A server-side history is needed.`}
                title="Too many schools to chart here"
              />
            ) : (
              <PlatformQueryError
                error={new Error("Schools changed while the history was loading.")}
                onRetry={() => void schools.refetch()}
                resource="school registration history"
              />
            )
          ) : schools.isError ? (
            <PlatformQueryError
              error={schools.error}
              onRetry={() => void schools.refetch()}
              resource="school registration history"
            />
          ) : points.length === 0 ? (
            <EmptyState
              description="No schools have been registered yet."
              title="No registration history"
            />
          ) : (
            <GrowthChart points={points} />
          )}

          <div className="border-t pt-4">
            <PlatformRevenueSummary canReadRevenue={canReadRevenue} />
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
