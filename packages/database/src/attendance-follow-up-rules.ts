import {
  AttendanceFollowUpStoreError,
  ATTENDANCE_FOLLOW_UP_LIMITS as limits,
} from "./attendance-follow-up-contracts.js";

/**
 * Pure counting rules for TD-9 Stage 3a, shared by the Prisma store and the test fake.
 *
 * A **school day** is a Monday-to-Friday date on which the school took at least one student
 * daily register, inside an active term when the school has active terms. Weekends never count;
 * holidays and other non-school days count only if a register was taken on them, because
 * Elimara has no school calendar yet. Dates are `YYYY-MM-DD` strings.
 */

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function isWeekday(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5;
}

/**
 * The most recent `window` school days on or before `asOf`, oldest first.
 * `registerDates` are the dates of the school's student daily registers (duplicates allowed).
 */
export function selectSchoolDays(
  registerDates: readonly string[],
  activeTerms: ReadonlyArray<{ startsOn: string; endsOn: string }>,
  asOf: string,
  window: number,
): string[] {
  const inTerm = (date: string) =>
    activeTerms.length === 0 ||
    activeTerms.some((term) => term.startsOn <= date && date <= term.endsOn);
  return [...new Set(registerDates)]
    .filter((date) => datePattern.test(date) && date <= asOf && isWeekday(date) && inTerm(date))
    .sort((left, right) => right.localeCompare(left))
    .slice(0, window)
    .reverse();
}

/**
 * Distinct absent school days per student. Only `ABSENT` marks count; `LATE`, `EARLY_DEPARTURE`
 * and `PRESENT` never do. Marks on dates outside `schoolDays` are ignored.
 */
export function tallyAbsentDays(
  marks: ReadonlyArray<{ studentId: string; date: string; status: string }>,
  schoolDays: ReadonlySet<string>,
): Map<string, string[]> {
  const byStudent = new Map<string, Set<string>>();
  for (const mark of marks) {
    if (mark.status !== "ABSENT" || !schoolDays.has(mark.date)) continue;
    const dates = byStudent.get(mark.studentId) ?? new Set<string>();
    dates.add(mark.date);
    byStudent.set(mark.studentId, dates);
  }
  return new Map(
    [...byStudent].map(([studentId, dates]) => [studentId, [...dates].sort()] as const),
  );
}

/** Throws INVALID_SETTING unless 5 ≤ window ≤ 60 and 1 ≤ threshold ≤ window. */
export function assertValidSetting(absentDaysThreshold: number, windowSchoolDays: number): void {
  const whole = Number.isInteger(absentDaysThreshold) && Number.isInteger(windowSchoolDays);
  if (
    !whole ||
    windowSchoolDays < limits.minWindow ||
    windowSchoolDays > limits.maxWindow ||
    absentDaysThreshold < limits.minThreshold ||
    absentDaysThreshold > windowSchoolDays
  ) {
    throw new AttendanceFollowUpStoreError(
      "INVALID_SETTING",
      `The window must be ${limits.minWindow} to ${limits.maxWindow} school days, and the threshold at least ${limits.minThreshold} and no more than the window.`,
    );
  }
}
