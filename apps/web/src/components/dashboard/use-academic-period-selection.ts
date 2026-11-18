import { useState } from "react";
import { useSchoolList } from "@/lib/api/school-data";

/**
 * An academic year or term as returned by the school configuration API. `startsOn` and `endsOn`
 * are date-only strings (`YYYY-MM-DD`), serialized by the server from date columns.
 */
export type AcademicPeriodOption = {
  id: string;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  startsOn?: string;
  endsOn?: string;
};

type PeriodListQuery = {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  error: Error | null;
};

export type AcademicPeriodSelection = {
  /** Whether the year and term lists may be requested (`academics.configuration.read`). */
  enabled: boolean;
  years: readonly AcademicPeriodOption[];
  terms: readonly AcademicPeriodOption[];
  selectedYearId: string;
  selectedTermId: string;
  selectedYear: AcademicPeriodOption | undefined;
  selectedTerm: AcademicPeriodOption | undefined;
  yearsQuery: PeriodListQuery;
  termsQuery: PeriodListQuery;
  /** Selects a year and resets the term to that year's default term. */
  selectYear: (yearId: string) => void;
  selectTerm: (termId: string) => void;
  /**
   * Refetches only the academic-year list. Terms and term-based reports load afterwards only if
   * no year was available before, because their requests depend on a selected year.
   */
  retryYears: () => void;
  /** Refetches only the selected year's term list; the selected year is kept. */
  retryTerms: () => void;
};

const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The viewer's device calendar date as `YYYY-MM-DD`. The school has no configured timezone in the
 * current data model or frontend context, so this is the only available source of "today"; it is
 * compared with the API's date-only period bounds without any timezone conversion.
 */
export function deviceToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

function hasDates(period: AcademicPeriodOption): period is AcademicPeriodOption & {
  startsOn: string;
  endsOn: string;
} {
  return (
    typeof period.startsOn === "string" &&
    typeof period.endsOn === "string" &&
    dateOnlyPattern.test(period.startsOn) &&
    dateOnlyPattern.test(period.endsOn)
  );
}

/**
 * The default period for `today` (a `YYYY-MM-DD` date), applied in order:
 * 1. the period whose dates contain today;
 * 2. otherwise the nearest upcoming period (earliest start after today);
 * 3. otherwise the latest available period (latest end date).
 * Date-only strings compare correctly as text. Periods without valid dates are ignored by the
 * date rules; if none has valid dates, the first returned period is used, as before.
 */
export function chooseDefaultPeriod(
  periods: readonly AcademicPeriodOption[],
  today: string,
): AcademicPeriodOption | undefined {
  const dated = periods.filter(hasDates);
  if (dated.length === 0 || !dateOnlyPattern.test(today)) return periods[0];

  const byStart = [...dated].sort((left, right) => left.startsOn.localeCompare(right.startsOn));
  const current = byStart.find((period) => period.startsOn <= today && today <= period.endsOn);
  if (current) return current;

  const upcoming = byStart.find((period) => period.startsOn > today);
  if (upcoming) return upcoming;

  return [...dated].sort(
    (left, right) =>
      right.endsOn.localeCompare(left.endsOn) || right.startsOn.localeCompare(left.startsOn),
  )[0];
}

function availableOrDefault(
  chosenId: string,
  periods: readonly AcademicPeriodOption[],
  today: string,
): string {
  if (chosenId && periods.some((period) => period.id === chosenId)) return chosenId;
  return chooseDefaultPeriod(periods, today)?.id ?? "";
}

/**
 * One academic year and term selection, shared by the dashboards that show term-based figures.
 *
 * Requests are unchanged: active years from
 * `GET /academic-years?limit=100&offset=0&status=ACTIVE` and active terms for the selected year
 * from `GET /terms?academicYearId=…&limit=100&status=ACTIVE`, with the same cache keys.
 *
 * The default year and term follow `chooseDefaultPeriod`. A user's choice is kept across
 * refetches and retries while it is still in the returned list; the default applies only before
 * a choice is made or when the chosen period is no longer available.
 *
 * `options.today` (`YYYY-MM-DD`) injects the date, for example in tests. Otherwise the device's
 * calendar date at mount is used, so the default does not shift while the page stays open.
 * `options.terms: false` selects a year only: no term list is requested and no term is selected.
 */
export function useAcademicPeriodSelection(
  enabled: boolean,
  options: { today?: string; terms?: boolean } = {},
): AcademicPeriodSelection {
  const [mountedToday] = useState(() => deviceToday());
  const today = options.today ?? mountedToday;
  const [yearId, setYearId] = useState("");
  const [termId, setTermId] = useState("");
  const yearsQuery = useSchoolList<AcademicPeriodOption>(
    "/academic-years",
    { limit: 100, offset: 0, status: "ACTIVE" },
    { enabled },
  );
  const years = yearsQuery.data?.data ?? [];
  const selectedYearId = availableOrDefault(yearId, years, today);
  const termsQuery = useSchoolList<AcademicPeriodOption>(
    "/terms",
    { academicYearId: selectedYearId || undefined, limit: 100, status: "ACTIVE" },
    { enabled: enabled && options.terms !== false && Boolean(selectedYearId) },
  );
  const terms = termsQuery.data?.data ?? [];
  const selectedTermId = availableOrDefault(termId, terms, today);

  return {
    enabled,
    years,
    terms,
    selectedYearId,
    selectedTermId,
    selectedYear: years.find((year) => year.id === selectedYearId),
    selectedTerm: terms.find((term) => term.id === selectedTermId),
    yearsQuery,
    termsQuery,
    selectYear: (nextYearId) => {
      setYearId(nextYearId);
      setTermId("");
    },
    selectTerm: setTermId,
    retryYears: () => void yearsQuery.refetch(),
    retryTerms: () => void termsQuery.refetch(),
  };
}
