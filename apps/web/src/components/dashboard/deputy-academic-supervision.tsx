import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import {
  academicYearListQuery,
  isNamedRecord,
} from "@/components/examinations/use-assessment-reference-names";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { canViewReport } from "@/config/report-permissions";
import { ApiClientError, apiRequest } from "@/lib/api/client";

/**
 * Deputy Headteacher academic supervision: a read-only monitoring view.
 *
 * Every figure is a count from `GET /schools/{schoolId}/assessments` (`assessments.read`) for the
 * selected academic year and term, grouped here by class and by subject. Class names come from
 * `GET /classes` (`academics.configuration.read`). No marks, grades or averages are read or
 * derived: the results contract deliberately implements no aggregate performance formula.
 *
 * Monitoring is not approval. This view changes nothing; lifecycle actions (moderation,
 * finalization, publication) stay on the Examinations page, each with its own server permission.
 */

const pageSize = 100;
/** At most this many assessments are read for one term; a larger term is reported as partial. */
export const supervisionAssessmentLimit = 1000;

export const stages = ["DRAFT", "OPEN", "MODERATION", "FINALIZED", "PUBLISHED"] as const;
export type Stage = (typeof stages)[number];
export const stageLabels: Record<Stage, string> = {
  DRAFT: "Draft",
  OPEN: "Open",
  MODERATION: "In moderation",
  FINALIZED: "Finalized",
  PUBLISHED: "Published",
};

export type SupervisedAssessment = {
  id: string;
  name: string;
  classId: string;
  streamId: string | null;
  /** Schedule dates (`YYYY-MM-DD`); null when the server omitted them. */
  startsOn: string | null;
  endsOn: string | null;
  subjectId: string;
  subjectName: string;
  status: Stage;
  eligibleCount: number;
  enteredCount: number;
  missingCount: number;
};

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

function parseAssessment(value: unknown): SupervisedAssessment | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (
    !isText(row.id) ||
    !isText(row.classId) ||
    !isText(row.subjectId) ||
    typeof row.subjectName !== "string" ||
    !stages.includes(row.status as Stage) ||
    !isCount(row.eligibleCount) ||
    !isCount(row.enteredCount) ||
    !isCount(row.missingCount)
  ) {
    return null;
  }
  const date = (field: unknown) =>
    isText(field) && datePattern.test(field.slice(0, 10)) ? field.slice(0, 10) : null;
  return {
    id: row.id,
    name: typeof row.name === "string" && row.name.trim() ? row.name.trim() : "Unnamed assessment",
    classId: row.classId,
    streamId: isText(row.streamId) ? row.streamId : null,
    startsOn: date(row.startsOn),
    endsOn: date(row.endsOn),
    subjectId: row.subjectId,
    subjectName: row.subjectName.trim(),
    status: row.status as Stage,
    eligibleCount: row.eligibleCount,
    enteredCount: row.enteredCount,
    missingCount: row.missingCount,
  };
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export type TermAssessments = { items: SupervisedAssessment[]; total: number; partial: boolean };

class MalformedAssessmentsError extends Error {
  constructor() {
    super("The server returned assessments in an unexpected format.");
  }
}

/** Reads the term's assessments page by page, up to `supervisionAssessmentLimit`. */
async function fetchTermAssessments(
  schoolId: string,
  academicYearId: string,
  termId: string,
  signal: AbortSignal,
): Promise<TermAssessments> {
  const items: SupervisedAssessment[] = [];
  let total = 0;
  for (let offset = 0; offset < supervisionAssessmentLimit; offset += pageSize) {
    const search = new URLSearchParams({
      academicYearId,
      termId,
      limit: String(pageSize),
      offset: String(offset),
    });
    const page = await apiRequest<{ data: unknown; meta?: { total?: unknown } }>(
      `/schools/${encodeURIComponent(schoolId)}/assessments?${search.toString()}`,
      { signal },
    );
    if (!Array.isArray(page.data) || !isCount(page.meta?.total)) {
      throw new MalformedAssessmentsError();
    }
    total = page.meta.total;
    for (const raw of page.data) {
      const parsed = parseAssessment(raw);
      if (!parsed) throw new MalformedAssessmentsError();
      items.push(parsed);
    }
    if (page.data.length < pageSize || items.length >= total) break;
  }
  return { items, total, partial: items.length < total };
}

type Tally = {
  key: string;
  label: string;
  assessments: number;
  expected: number;
  entered: number;
  missing: number;
  stages: Record<Stage, number>;
};

function emptyTally(key: string, label: string): Tally {
  return {
    key,
    label,
    assessments: 0,
    expected: 0,
    entered: 0,
    missing: 0,
    stages: { DRAFT: 0, OPEN: 0, MODERATION: 0, FINALIZED: 0, PUBLISHED: 0 },
  };
}

function tallyBy(
  items: readonly SupervisedAssessment[],
  keyOf: (item: SupervisedAssessment) => string,
  labelOf: (item: SupervisedAssessment) => string,
): Tally[] {
  const tallies = new Map<string, Tally>();
  for (const item of items) {
    const key = keyOf(item);
    const tally = tallies.get(key) ?? emptyTally(key, labelOf(item));
    tally.assessments += 1;
    tally.expected += item.eligibleCount;
    tally.entered += item.enteredCount;
    tally.missing += item.missingCount;
    tally.stages[item.status] += 1;
    tallies.set(key, tally);
  }
  // Most missing results first, then most work still in progress, then by name.
  return [...tallies.values()].sort(
    (left, right) =>
      right.missing - left.missing ||
      outstanding(right) - outstanding(left) ||
      left.label.localeCompare(right.label),
  );
}

/** Assessments not yet finalized: draft, open, or in moderation. */
const outstanding = (tally: Tally) =>
  tally.stages.DRAFT + tally.stages.OPEN + tally.stages.MODERATION;

export function examinationsHref(filters: Record<string, string>) {
  return `/examinations?${new URLSearchParams(filters).toString()}`;
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/**
 * The selected term's assessments, read once and shared by every Deputy dashboard section that
 * needs them (one cache key, so one set of requests).
 */
export function useTermAssessments(academicPeriod: AcademicPeriodSelection, enabled: boolean) {
  const { school } = useAuth();
  const schoolId = school?.id;
  const { selectedYearId, selectedTermId } = academicPeriod;
  return useQuery({
    queryKey: ["school-data", schoolId, "deputy-term-assessments", selectedYearId, selectedTermId],
    queryFn: ({ signal }) =>
      fetchTermAssessments(schoolId ?? "", selectedYearId, selectedTermId, signal),
    enabled: Boolean(schoolId) && Boolean(selectedYearId && selectedTermId) && enabled,
  });
}

export function DeputyAcademicSupervision({
  academicPeriod,
}: {
  academicPeriod: AcademicPeriodSelection;
}) {
  const { school } = useAuth();
  const granted = new Set(school?.permissions ?? []);
  // Monitoring needs the assessment list; without it the view is not offered at all.
  if (!granted.has("assessments.read")) return null;
  return (
    <DeputyAcademicSupervisionCard
      academicPeriod={academicPeriod}
      canReadConfiguration={granted.has("academics.configuration.read")}
      canReadAcademicReport={canViewReport("academics", granted)}
      holdsApprovalPermission={granted.has("results.finalize") || granted.has("results.publish")}
    />
  );
}

function DeputyAcademicSupervisionCard({
  academicPeriod,
  canReadConfiguration,
  canReadAcademicReport,
  holdsApprovalPermission,
}: {
  academicPeriod: AcademicPeriodSelection;
  canReadConfiguration: boolean;
  canReadAcademicReport: boolean;
  holdsApprovalPermission: boolean;
}) {
  const { school } = useAuth();
  const schoolId = school?.id;
  const { selectedYearId, selectedTermId } = academicPeriod;
  const hasPeriod = Boolean(canReadConfiguration && selectedYearId && selectedTermId);

  const assessments = useTermAssessments(academicPeriod, hasPeriod);
  // Same cache key as the Examinations name lookup, so the class list is requested once.
  const classes = useQuery(academicYearListQuery(schoolId, "/classes", selectedYearId, hasPeriod));
  const classNames = useMemo(
    () =>
      new Map(
        (classes.data?.data ?? [])
          .filter(isNamedRecord)
          .map((record) => [record.id, record.name.trim()]),
      ),
    [classes.data],
  );

  const items = assessments.data?.items ?? [];
  const byClass = tallyBy(
    items,
    (item) => item.classId,
    (item) => classNames.get(item.classId) ?? "Class name unavailable",
  );
  const bySubject = tallyBy(
    items,
    (item) => item.subjectId,
    (item) => item.subjectName || "Subject name unavailable",
  );
  const period =
    academicPeriod.selectedYear && academicPeriod.selectedTerm
      ? `${academicPeriod.selectedYear.name} · ${academicPeriod.selectedTerm.name}`
      : null;

  let body: ReactNode;
  if (!canReadConfiguration) {
    body = (
      <Notice>
        Academic progress needs an academic year and term, and this workspace cannot list them.
      </Notice>
    );
  } else if (!hasPeriod) {
    body = <Notice>Select an academic year and term under School report.</Notice>;
  } else if (assessments.isError) {
    body =
      assessments.error instanceof ApiClientError && assessments.error.status === 403 ? (
        <Notice>The server did not authorize the assessment list for this workspace.</Notice>
      ) : (
        <div className="space-y-3" role="alert">
          <RequestError error={assessments.error} />
          <Button
            onClick={() => void assessments.refetch()}
            size="sm"
            type="button"
            variant="outline"
          >
            Retry academic progress
          </Button>
        </div>
      );
  } else if (assessments.isPending) {
    body = (
      <p className="text-sm text-muted-foreground" role="status">
        Loading assessments for this term...
      </p>
    );
  } else if (items.length === 0) {
    body = <Notice>No assessments are scheduled for this term.</Notice>;
  } else {
    body = (
      <div className="space-y-6">
        {assessments.data?.partial && (
          <p
            className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm"
            role="status"
          >
            Counts cover the first {items.length} of {assessments.data.total} assessments this term,
            so they are incomplete. Use the Examinations page for the full list.
          </p>
        )}
        <SupervisionTable
          caption="Assessment completion by class"
          firstHeader="Class"
          linkFor={(tally) => examinationsHref({ classId: tally.key, termId: selectedTermId })}
          tallies={byClass}
        />
        <SupervisionTable
          caption="Assessment progress by subject"
          firstHeader="Subject"
          tallies={bySubject}
        />
      </div>
    );
  }

  return (
    <section aria-labelledby="deputy-academic-supervision-heading">
      <Card className="shadow-none">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base" id="deputy-academic-supervision-heading">
            Academic progress monitoring
          </CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">
            Read-only monitoring of assessment progress
            {period ? ` for ${period}` : " for the selected term"}, by class and by subject. The
            academic year and term are chosen under School report.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {body}
          {hasPeriod && (
            <nav aria-label="Follow up outstanding assessments" className="flex flex-wrap gap-2">
              {(["OPEN", "MODERATION"] as const).map((status) => (
                <Button asChild key={status} size="sm" variant="outline">
                  <Link to={examinationsHref({ status, termId: selectedTermId })}>
                    Review {stageLabels[status].toLowerCase()} assessments
                  </Link>
                </Button>
              ))}
              {canReadAcademicReport && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/reports">Open academic reports</Link>
                </Button>
              )}
            </nav>
          )}
          <p
            className="text-xs leading-5 text-muted-foreground"
            data-testid="supervision-authority"
          >
            Monitoring only: this view changes no assessment or result.{" "}
            {holdsApprovalPermission
              ? "Finalizing and publishing results remain separate actions on the Examinations page."
              : "Finalizing and publishing results need permissions this workspace does not hold."}
          </p>
          <ul className="grid gap-2 text-xs leading-5 text-muted-foreground sm:grid-cols-2">
            <li className="rounded-md border border-dashed p-3">
              Syllabus coverage is not recorded in Elimara yet.
            </li>
            <li className="rounded-md border border-dashed p-3">
              Performance averages are not calculated: the results contract defines no aggregate
              formula, so only completion counts are shown.
            </li>
            <li className="rounded-md border border-dashed p-3">
              Subjects are not linked to departments, so progress cannot be grouped by department.
            </li>
            <li className="rounded-md border border-dashed p-3">
              Academic concerns are not recorded as individual records. They can go to the
              Headteacher in a report or a matter under Leadership coordination.
            </li>
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}

function SupervisionTable({
  caption,
  firstHeader,
  tallies,
  linkFor,
}: {
  caption: string;
  firstHeader: string;
  tallies: readonly Tally[];
  linkFor?: (tally: Tally) => string;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{caption}</h3>
      <DashboardDataTable
        caption={caption}
        headers={[
          firstHeader,
          "Assessments",
          ...stages.map((stage) => stageLabels[stage]),
          "Expected results",
          "Entered",
          "Missing",
          ...(linkFor ? ["Follow up"] : []),
        ]}
      >
        {tallies.map((tally) => (
          <tr className="border-t" data-tally={tally.key} key={tally.key}>
            <th className="px-4 py-3 font-medium" scope="row">
              {tally.label}
              {tally.missing > 0 && (
                <span className="ml-2 text-xs font-normal text-amber-700 dark:text-amber-400">
                  Needs attention
                </span>
              )}
            </th>
            <td className="px-4 py-3 tabular-nums">{tally.assessments}</td>
            {stages.map((stage) => (
              <td className="px-4 py-3 tabular-nums" data-stage={stage} key={stage}>
                {tally.stages[stage]}
              </td>
            ))}
            <td className="px-4 py-3 tabular-nums">{tally.expected}</td>
            <td className="px-4 py-3 tabular-nums">{tally.entered}</td>
            <td className="px-4 py-3 tabular-nums">{tally.missing}</td>
            {linkFor && (
              <td className="px-4 py-3">
                <Link
                  aria-label={`Review ${tally.label} assessments`}
                  className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                  to={linkFor(tally)}
                >
                  Review
                </Link>
              </td>
            )}
          </tr>
        ))}
      </DashboardDataTable>
    </div>
  );
}
