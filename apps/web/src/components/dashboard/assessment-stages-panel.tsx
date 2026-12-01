import type { ReactNode } from "react";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import {
  type AcademicPeriodSelection,
  useAcademicPeriodSelection,
} from "@/components/dashboard/use-academic-period-selection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiClientError } from "@/lib/api/client";
import { useSchoolList } from "@/lib/api/school-data";

/**
 * Lifecycle stages shown to Headteachers. The values are the `status` filter accepted by
 * `GET /schools/{schoolId}/assessments` (apps/api/src/modules/assessments/assessment-router.ts).
 * `DRAFT` is deliberately not shown.
 */
export const assessmentStages = [
  { status: "OPEN", label: "Open" },
  { status: "MODERATION", label: "In moderation" },
  { status: "FINALIZED", label: "Finalized" },
  { status: "PUBLISHED", label: "Published" },
] as const;

/**
 * Read-only counts of assessments in each lifecycle stage for one academic year and term.
 *
 * Each count comes from the existing assessment list's `meta.total`, requested with the smallest
 * page size the API accepts (1). The returned row is never read or rendered: no assessment
 * details, marks, or report cards are shown, and the panel offers no lifecycle actions. The
 * server authorizes every request; the permission check here only decides whether to ask.
 */
export function AssessmentStagesPanel({
  academicPeriod,
}: {
  /**
   * A shared academic year and term selection, owned by the page (the Headteacher dashboard
   * shares it with its School report). When absent, the panel keeps its own selectors.
   */
  academicPeriod?: AcademicPeriodSelection;
} = {}) {
  const { school } = useAuth();
  const permissions = school?.permissions ?? [];
  if (!permissions.includes("assessments.read")) return null;
  return (
    <AssessmentStagesCard
      academicPeriod={academicPeriod}
      canSelectPeriod={permissions.includes("academics.configuration.read")}
    />
  );
}

function AssessmentStagesCard({
  canSelectPeriod,
  academicPeriod,
}: {
  canSelectPeriod: boolean;
  academicPeriod: AcademicPeriodSelection | undefined;
}) {
  // A supplied selection replaces the panel's own; the internal hook is then disabled.
  const ownAcademicPeriod = useAcademicPeriodSelection(canSelectPeriod && !academicPeriod);
  const period = academicPeriod ?? ownAcademicPeriod;
  const isShared = Boolean(academicPeriod);
  const { selectedYearId, selectedTermId, yearsQuery: years, termsQuery: terms } = period;

  let body: ReactNode;
  if (!canSelectPeriod) {
    body = (
      <PanelNotice>
        Assessment stages need an academic year and term, and this workspace cannot list them.
      </PanelNotice>
    );
  } else if (years.isError || terms.isError) {
    body = <RequestError error={years.error ?? terms.error} />;
  } else if (years.isPending || (selectedYearId && terms.isPending)) {
    body = <PanelNotice>Loading academic years and terms...</PanelNotice>;
  } else if (!selectedYearId || !selectedTermId) {
    body = (
      <PanelNotice>Select an active academic year and term to view assessment stages.</PanelNotice>
    );
  } else {
    body = (
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {assessmentStages.map((stage) => (
          <StageCount
            academicYearId={selectedYearId}
            key={stage.status}
            label={stage.label}
            status={stage.status}
            termId={selectedTermId}
          />
        ))}
      </dl>
    );
  }

  return (
    <section aria-labelledby="assessment-stages-heading">
      <Card className="shadow-none">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base" id="assessment-stages-heading">
            Assessments by stage
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Counts of assessments in each lifecycle stage for the selected term. Read-only.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {canSelectPeriod && isShared && (
            <p className="text-sm text-muted-foreground" data-testid="assessment-stages-period">
              {period.selectedYear && period.selectedTerm
                ? `Showing ${period.selectedYear.name} · ${period.selectedTerm.name}. `
                : ""}
              The academic year and term are chosen under School report.
            </p>
          )}
          {canSelectPeriod && !isShared && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Assessment academic year
                </span>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3"
                  onChange={(event) => period.selectYear(event.target.value)}
                  value={selectedYearId}
                >
                  <option value="">Choose a year</option>
                  {period.years.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">Assessment term</span>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3"
                  onChange={(event) => period.selectTerm(event.target.value)}
                  value={selectedTermId}
                >
                  <option value="">Choose a term</option>
                  {period.terms.map((term) => (
                    <option key={term.id} value={term.id}>
                      {term.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {body}
        </CardContent>
      </Card>
    </section>
  );
}

function PanelNotice({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function StageCount({
  status,
  label,
  academicYearId,
  termId,
}: {
  status: (typeof assessmentStages)[number]["status"];
  label: string;
  academicYearId: string;
  termId: string;
}) {
  const query = useSchoolList<unknown>("/assessments", {
    academicYearId,
    termId,
    status,
    limit: 1,
    offset: 0,
  });
  const total = query.data?.meta.total;

  let value: ReactNode;
  let note: string;
  let state: "loading" | "count" | "zero" | "restricted" | "error" | "unavailable";
  if (query.isError) {
    if (query.error instanceof ApiClientError && query.error.status === 403) {
      state = "restricted";
      value = "Not authorized";
      note = "The server did not authorize this count.";
    } else {
      state = "error";
      value = "Unavailable";
      note = "This count could not be loaded.";
    }
  } else if (query.isPending) {
    state = "loading";
    value = "Loading...";
    note = "Counting assessments";
  } else if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) {
    state = "unavailable";
    value = "Unavailable";
    note = "The server did not return a count.";
  } else if (total === 0) {
    state = "zero";
    value = 0;
    note = "No assessments at this stage";
  } else {
    state = "count";
    value = total;
    note = total === 1 ? "1 assessment" : `${total} assessments`;
  }

  return (
    <div className="rounded-lg border p-4" data-stage={status} data-stage-state={state}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd
        className={
          typeof value === "number"
            ? "mt-1 text-2xl font-semibold tabular-nums"
            : "mt-1 text-sm font-medium text-muted-foreground"
        }
      >
        {value}
      </dd>
      <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>
      {state === "error" && (
        <dd className="mt-2 space-y-2">
          <RequestError error={query.error} />
          <Button onClick={() => void query.refetch()} size="sm" type="button" variant="outline">
            Retry {label.toLowerCase()} count
          </Button>
        </dd>
      )}
    </div>
  );
}
