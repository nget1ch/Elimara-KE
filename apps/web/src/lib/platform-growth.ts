import { apiRequest } from "@/lib/api/client";
import type { PlatformPage, PlatformSchool } from "@/lib/api/platform-types";

/** One calendar month (UTC) of cumulative school registrations. */
export type SchoolGrowthPoint = {
  month: string;
  label: string;
  total: number;
  added: number;
};

export type GrowthRange = "6" | "12" | "all";

const pageSize = 100;
/** Above this many schools the history is not read in the browser. */
export const maximumSchoolsForHistory = 5000;

export class IncompleteSchoolListError extends Error {
  constructor(readonly reason: "too-many" | "changed") {
    super(reason);
  }
}

/**
 * Reads every school record page by page. Used only when the number read matches the server's
 * total, so the history never silently omits schools.
 */
export async function fetchAllSchools(signal: AbortSignal): Promise<PlatformSchool[]> {
  const schools: PlatformSchool[] = [];
  let total = Number.POSITIVE_INFINITY;
  for (let offset = 0; offset < total; offset += pageSize) {
    const page = await apiRequest<PlatformPage<PlatformSchool>>(
      `/platform/schools?limit=${pageSize}&offset=${offset}`,
      { signal },
    );
    if (offset === 0) {
      total = page.meta.total;
      if (total > maximumSchoolsForHistory) throw new IncompleteSchoolListError("too-many");
    } else if (page.meta.total !== total) {
      throw new IncompleteSchoolListError("changed");
    }
    schools.push(...page.data);
    if (page.data.length === 0) break;
  }
  if (schools.length !== total || new Set(schools.map((school) => school.id)).size !== total) {
    throw new IncompleteSchoolListError("changed");
  }
  return schools;
}

const monthLabel = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Cumulative registrations at the end of each month, from the first registration to the current
 * month. Counts every registered school whatever its current lifecycle status: no status history
 * exists, so this is not the number of active schools over time.
 */
export function monthlySchoolGrowth(
  createdAt: readonly string[],
  now: Date = new Date(),
): SchoolGrowthPoint[] {
  const dates = createdAt
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()));
  if (dates.length === 0) return [];
  const addedByMonth = new Map<string, number>();
  for (const date of dates) {
    const key = monthKey(date);
    addedByMonth.set(key, (addedByMonth.get(key) ?? 0) + 1);
  }
  const times = dates.map((date) => date.getTime());
  const first = new Date(Math.min(...times));
  // End at the later of the current month and the newest registration, so a browser clock that
  // runs behind the server never drops recorded schools from the totals.
  const last = new Date(Math.max(now.getTime(), ...times));
  const cursor = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1));
  const end = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1));
  const points: SchoolGrowthPoint[] = [];
  let total = 0;
  while (cursor <= end) {
    const key = monthKey(cursor);
    const added = addedByMonth.get(key) ?? 0;
    total += added;
    points.push({ month: key, label: monthLabel.format(cursor), total, added });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return points;
}

/**
 * The months shown for a range. "all" starts at the first registration. A 6- or 12-month range
 * always covers that many months ending with the latest one; months before the first
 * registration are included with a total of 0, because no school had been registered yet.
 * An empty history stays empty so the chart shows its empty state, not a line of zeros.
 */
export function limitGrowthRange(
  points: readonly SchoolGrowthPoint[],
  range: GrowthRange,
): SchoolGrowthPoint[] {
  if (range === "all" || points.length === 0) return [...points];
  const months = Number(range);
  if (points.length >= months) return points.slice(-months);
  const [firstPoint] = points;
  if (!firstPoint) return [];
  const [year, month] = firstPoint.month.split("-").map(Number);
  const earlier: SchoolGrowthPoint[] = [];
  for (let offset = months - points.length; offset > 0; offset -= 1) {
    const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1 - offset, 1));
    earlier.push({ month: monthKey(date), label: monthLabel.format(date), total: 0, added: 0 });
  }
  return [...earlier, ...points];
}
