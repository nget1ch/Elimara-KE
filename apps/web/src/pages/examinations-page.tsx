import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { AssessmentEditor } from "@/components/examinations/assessment-editor";
import { AssessmentLifecycle } from "@/components/examinations/assessment-lifecycle";
import type { Assessment, AssessmentStatus } from "@/components/examinations/assessment-types";
import { StudentReportCard } from "@/components/examinations/student-report-card";
import { useAssessmentFilterOptions } from "@/components/examinations/use-assessment-filter-options";
import {
  type AssessmentReferenceNames,
  useAssessmentReferenceNames,
} from "@/components/examinations/use-assessment-reference-names";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { ApiClientError } from "@/lib/api/client";
import { useSchoolList } from "@/lib/api/school-data";

const statuses: Array<{ value: AssessmentStatus; label: string }> = [
  { value: "DRAFT", label: "Draft" },
  { value: "OPEN", label: "Open" },
  { value: "MODERATION", label: "Moderation" },
  { value: "FINALIZED", label: "Finalized" },
  { value: "PUBLISHED", label: "Published" },
];

const controlClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

type ActionMessage = { message: string; kind: "success" | "error" } | null;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Starting filters from the page URL (for example `/examinations?status=OPEN&termId=…`), so other
 * views can link to a filtered list instead of duplicating it. Only a known status and UUID-shaped
 * class and term IDs are accepted; anything else falls back to "all". The values only select what
 * the page requests; the server still authorizes and scopes every request to the school.
 */
function initialFilters() {
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const status = params.get("status") ?? "";
  const classId = params.get("classId") ?? "";
  const termId = params.get("termId") ?? "";
  return {
    status: statuses.some((option) => option.value === status) ? status : "all",
    classId: uuidPattern.test(classId) ? classId : "all",
    termId: uuidPattern.test(termId) ? termId : "all",
  };
}

export function ExaminationsPage() {
  const { school } = useAuth();
  const [initial] = useState(initialFilters);
  const [status, setStatus] = useState(initial.status);
  const [search, setSearch] = useState("");
  const [classId, setClassId] = useState(initial.classId);
  const [termId, setTermId] = useState(initial.termId);
  const [offset, setOffset] = useState(0);
  const [actionMessage, setActionMessage] = useState<ActionMessage>(null);
  const canReadAssessments = Boolean(school?.permissions.includes("assessments.read"));
  const canManage = Boolean(school?.permissions.includes("assessments.manage"));
  // Header wording only; each lifecycle action keeps its own permission check.
  const canChangeAssessments =
    canManage ||
    [
      "results.enter",
      "results.correct",
      "results.moderate",
      "results.finalize",
      "results.publish",
    ].some((permission) => school?.permissions.includes(permission));
  const canReadConfiguration =
    canReadAssessments && Boolean(school?.permissions.includes("academics.configuration.read"));
  // Status, class, and term are filtered by the server (GET /assessments); the API orders results
  // by start date, name, and ID, so offset pages are stable.
  const assessments = useSchoolList<Assessment>(
    "/assessments",
    {
      limit: assessmentPageSize,
      offset,
      status: status === "all" ? undefined : status,
      classId: classId === "all" ? undefined : classId,
      termId: termId === "all" ? undefined : termId,
    },
    { enabled: canReadAssessments },
  );

  const loadedAssessments = assessments.data?.data ?? [];
  const total = assessments.data?.meta.total ?? 0;
  // Class, stream, and term names come from the academic configuration reads; without that
  // permission no lookup is requested and numbered placeholders are shown instead of raw IDs.
  const names = useAssessmentReferenceNames(loadedAssessments, canReadConfiguration);
  const filterOptions = useAssessmentFilterOptions(canReadConfiguration);
  const pageOptions = (ids: readonly string[], label: (id: string) => { label: string }) =>
    [...new Set(ids)]
      .map((id) => ({ id, label: label(id).label }))
      .sort((left, right) => left.label.localeCompare(right.label));
  // Without configuration access, options can only come from the loaded page; the selected value
  // stays listed so the filter can always be seen and cleared.
  const classOptions = filterOptions.available
    ? filterOptions.classes
    : pageOptions(
        [...loadedAssessments.map((assessment) => assessment.classId), ...selected(classId)],
        names.classLabel,
      );
  const termOptions = filterOptions.available
    ? filterOptions.terms
    : pageOptions(
        [...loadedAssessments.map((assessment) => assessment.termId), ...selected(termId)],
        names.termLabel,
      );
  const hasServerFilters = status !== "all" || classId !== "all" || termId !== "all";
  // The API has no text search, so search narrows only the assessments on the current page.
  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleAssessments = loadedAssessments.filter(
    (assessment) =>
      !searchTerm ||
      [
        assessment.name,
        assessment.subjectName,
        names.classLabel(assessment.classId).label,
        names.streamLabel(assessment.streamId).label,
        names.termLabel(assessment.termId).label,
        assessment.classId,
        assessment.streamId ?? "",
        assessment.termId,
      ].some((value) => value.toLocaleLowerCase().includes(searchTerm)),
  );
  const pageCount = Math.max(1, Math.ceil(total / assessmentPageSize));
  const currentPage = Math.floor(offset / assessmentPageSize) + 1;

  /** Applies a server-side filter change and returns to the first page. */
  function changeFilter(update: () => void) {
    update();
    setOffset(0);
  }

  function resetFilters() {
    setSearch("");
    changeFilter(() => {
      setStatus("all");
      setClassId("all");
      setTermId("all");
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-sm font-medium text-primary">Assessment</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Assessments and results
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          {canChangeAssessments
            ? "Review assessment schedules and result completion, manage verified result lifecycle actions, and view published report cards for authorized school students."
            : "Review assessment schedules and result completion, and view published report cards for authorized school students."}
        </p>
      </section>

      <Card className="shadow-none">
        <CardContent className="space-y-5 p-4 sm:p-5">
          {actionMessage && (
            <p
              aria-live={actionMessage.kind === "error" ? "assertive" : "polite"}
              className={`rounded-md border p-3 text-sm ${
                actionMessage.kind === "error"
                  ? "border-destructive/30 bg-destructive/5 text-destructive"
                  : "border-emerald-600/30 bg-emerald-600/5"
              }`}
              role={actionMessage.kind === "error" ? "alert" : "status"}
            >
              {actionMessage.message}
            </p>
          )}
          {canManage && canReadAssessments && !assessments.isPending && !assessments.isError && (
            <div className="flex justify-end">
              <AssessmentEditor
                onSaved={(message) => setActionMessage({ message, kind: "success" })}
              />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="space-y-1.5 text-sm">
              <span className="text-xs font-medium text-muted-foreground">Search</span>
              <input
                autoComplete="off"
                className={controlClassName}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, subject, class, stream, or term"
                type="search"
                value={search}
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-xs font-medium text-muted-foreground">Assessment status</span>
              <select
                className={controlClassName}
                onChange={(event) => {
                  const next = event.target.value;
                  changeFilter(() => setStatus(next));
                }}
                value={status}
              >
                <option value="all">All statuses</option>
                {statuses.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-xs font-medium text-muted-foreground">Class</span>
              <select
                className={controlClassName}
                onChange={(event) => {
                  const next = event.target.value;
                  changeFilter(() => setClassId(next));
                }}
                value={classId}
              >
                <option value="all">All classes</option>
                {classOptions.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-xs font-medium text-muted-foreground">Academic term</span>
              <select
                className={controlClassName}
                onChange={(event) => {
                  const next = event.target.value;
                  changeFilter(() => setTermId(next));
                }}
                value={termId}
              >
                <option value="all">All terms</option>
                {termOptions.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {filterOptions.isError && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <p role="alert">Class and term options could not be loaded.</p>
              <Button onClick={filterOptions.retry} size="sm" type="button" variant="outline">
                Retry filter options
              </Button>
            </div>
          )}

          {!canReadAssessments ? (
            <UnauthorizedState
              description="The server-returned school permissions do not include assessment read access."
              title="Assessment access unavailable"
            />
          ) : assessments.isPending ? (
            <LoadingState className="min-h-40" message="Loading assessments..." />
          ) : assessments.isError && isPermissionDenied(assessments.error) ? (
            <UnauthorizedState
              description="Your current school access does not allow assessment data to be viewed. Contact a school administrator if you believe this is incorrect."
              title="Assessment access denied"
            />
          ) : assessments.isError ? (
            <ErrorState
              message="Assessments could not be loaded. Please try again."
              onRetry={() => void assessments.refetch()}
            />
          ) : total === 0 && !hasServerFilters ? (
            <EmptyState
              className="min-h-40 justify-center"
              description="Assessments will appear here when they are available for this school."
              title="No assessments found"
            />
          ) : total === 0 ? (
            <EmptyState
              action={
                <Button className="mt-4" onClick={resetFilters} variant="outline">
                  Clear filters
                </Button>
              }
              className="min-h-40 justify-center"
              description="No assessments match the selected status, class, and term."
              title="No matching assessments"
            />
          ) : loadedAssessments.length === 0 ? (
            <EmptyState
              action={
                <Button className="mt-4" onClick={() => setOffset(0)} variant="outline">
                  Go to first page
                </Button>
              }
              className="min-h-40 justify-center"
              description="This page has no assessments. The list may have changed since it was opened."
              title="No assessments on this page"
            />
          ) : (
            <section aria-label="Assessment list" className="space-y-3">
              <AssessmentPagination
                currentPage={currentPage}
                disabled={assessments.isFetching}
                loadedCount={loadedAssessments.length}
                offset={offset}
                onNext={() => setOffset(offset + assessmentPageSize)}
                onPrevious={() => setOffset(Math.max(0, offset - assessmentPageSize))}
                pageCount={pageCount}
                total={total}
              />
              {searchTerm && (
                <p aria-live="polite" className="text-xs text-muted-foreground">
                  Search matches {visibleAssessments.length} of the {loadedAssessments.length}{" "}
                  assessments on this page. It does not search other pages.
                </p>
              )}
              {visibleAssessments.length === 0 && (
                <EmptyState
                  action={
                    <Button className="mt-4" onClick={() => setSearch("")} variant="outline">
                      Clear search
                    </Button>
                  }
                  className="min-h-32 justify-center"
                  description="No assessment on this page matches the search. Clear it or move to another page."
                  title="No matching assessments on this page"
                />
              )}
              <div className="grid gap-3 lg:grid-cols-2">
                {visibleAssessments.map((assessment) => (
                  <AssessmentCard
                    assessment={assessment}
                    canManage={canManage}
                    key={assessment.id}
                    names={names}
                    onSaved={(message) => setActionMessage({ message, kind: "success" })}
                    onLifecycleMessage={(message, kind) =>
                      setActionMessage(message ? { message, kind } : null)
                    }
                  />
                ))}
              </div>
            </section>
          )}
        </CardContent>
      </Card>
      <StudentReportCard />
    </div>
  );
}

const assessmentPageSize = 25;

function selected(value: string): string[] {
  return value === "all" ? [] : [value];
}

function AssessmentPagination({
  total,
  offset,
  loadedCount,
  currentPage,
  pageCount,
  disabled,
  onPrevious,
  onNext,
}: {
  total: number;
  offset: number;
  loadedCount: number;
  currentPage: number;
  pageCount: number;
  disabled: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <nav
      aria-label="Assessment pages"
      className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
    >
      <p aria-live="polite" className="text-xs text-muted-foreground">
        Showing {offset + 1}–{offset + loadedCount} of {total} assessments · Page {currentPage} of{" "}
        {pageCount}
      </p>
      <div className="flex gap-2">
        <Button
          disabled={disabled || offset === 0}
          onClick={onPrevious}
          size="sm"
          type="button"
          variant="outline"
        >
          Previous page
        </Button>
        <Button
          disabled={disabled || offset + loadedCount >= total}
          onClick={onNext}
          size="sm"
          type="button"
          variant="outline"
        >
          Next page
        </Button>
      </div>
    </nav>
  );
}

function AssessmentCard({
  assessment,
  canManage,
  names,
  onSaved,
  onLifecycleMessage,
}: {
  assessment: Assessment;
  canManage: boolean;
  names: AssessmentReferenceNames;
  onSaved: (message: string) => void;
  onLifecycleMessage: (message: string, kind: "success" | "error") => void;
}) {
  const statusLabel = statuses.find(({ value }) => value === assessment.status)?.label;

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h2 className="break-words font-semibold">{assessment.name}</h2>
            <p className="text-sm text-muted-foreground">{assessment.subjectName}</p>
          </div>
          <Badge className="w-fit shrink-0" variant="outline">
            {statusLabel ?? assessment.status}
          </Badge>
        </div>

        <dl className="grid gap-x-4 gap-y-3 border-y py-4 text-sm sm:grid-cols-2">
          <AssessmentDetail label="Class" value={names.classLabel(assessment.classId).label} />
          <AssessmentDetail label="Stream" value={names.streamLabel(assessment.streamId).label} />
          <AssessmentDetail
            label="Academic term"
            value={names.termLabel(assessment.termId).label}
          />
          <AssessmentDetail
            label="Assessment date"
            value={formatAssessmentDates(assessment.startsOn, assessment.endsOn)}
          />
        </dl>

        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <p>
            Results entered:{" "}
            <span className="font-semibold">
              {assessment.enteredCount} / {assessment.eligibleCount}
            </span>
          </p>
          <p>
            Missing: <span className="font-semibold">{assessment.missingCount}</span>
          </p>
        </div>
        <AssessmentLifecycle assessment={assessment} onMessage={onLifecycleMessage} />
        {canManage && assessment.status === "DRAFT" && (
          <div className="flex justify-end border-t pt-3">
            <AssessmentEditor assessment={assessment} onSaved={onSaved} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AssessmentDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-all font-mono text-xs">{value}</dd>
    </div>
  );
}

function formatAssessmentDates(startsOn: string, endsOn: string) {
  const format = (value: string) =>
    new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  return startsOn === endsOn ? format(startsOn) : `${format(startsOn)} – ${format(endsOn)}`;
}

function isPermissionDenied(error: Error | null): boolean {
  return error instanceof ApiClientError && error.status === 403;
}
