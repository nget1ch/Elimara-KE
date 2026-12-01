import { useState } from "react";
import { RequestError } from "@/components/api/request-state";
import type { AcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type Report,
  type ReportEntry,
  type ReportInput,
  type ReportSectionKey,
  type ReportSummary,
  reportSections,
  useLeadershipList,
  useLeadershipMutation,
  useLeadershipRecord,
} from "@/lib/api/leadership";
import {
  day,
  InputField,
  MutationError,
  Section,
  StatusBadge,
  TextField,
  Timeline,
} from "./shared";

const entryHeadings: Record<ReportEntry["kind"], string> = {
  RESPONSE: "Response",
  FOLLOW_UP_REQUESTED: "Follow-up requested",
  FOLLOW_UP_PROVIDED: "Follow-up provided",
  CLOSED: "Closed",
};

function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

/** Monday of the current week to today, the default reporting period. */
function defaultPeriod() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return { from: localDate(monday), to: localDate(today) };
}

function ReportList({
  title,
  items,
  isPending,
  error,
  empty,
  onOpen,
}: {
  title: string;
  items: ReportSummary[];
  isPending: boolean;
  error: Error | null;
  empty: string;
  onOpen: (id: string) => void;
}) {
  return (
    <Section title={title}>
      {error ? (
        <RequestError error={error} />
      ) : isPending ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading reports...
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((report) => (
            <li className="flex flex-wrap items-center gap-3 p-3 text-sm" key={report.id}>
              <span className="font-medium">
                {day(report.periodFrom)} to {day(report.periodTo)}
              </span>
              {!report.viewerIsAuthor && (
                <span className="text-muted-foreground">by {report.author.name}</span>
              )}
              <StatusBadge status={report.status} />
              <Button
                aria-label={`Open report for ${day(report.periodFrom)} to ${day(report.periodTo)}${report.viewerIsAuthor ? "" : ` by ${report.author.name}`}`}
                className="ml-auto"
                onClick={() => onOpen(report.id)}
                size="sm"
                type="button"
                variant="outline"
              >
                Open
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ReportForm({
  existing,
  academicPeriod,
  onSaved,
  onCancel,
}: {
  existing?: Report;
  academicPeriod: AcademicPeriodSelection;
  onSaved: (id: string) => void;
  onCancel: () => void;
}) {
  const fallback = defaultPeriod();
  const [from, setFrom] = useState(existing?.periodFrom ?? fallback.from);
  const [to, setTo] = useState(existing?.periodTo ?? fallback.to);
  const termAvailable = Boolean(academicPeriod.selectedYearId && academicPeriod.selectedTermId);
  const [linkTerm, setLinkTerm] = useState(existing ? Boolean(existing.termId) : termAvailable);
  const [sections, setSections] = useState<Partial<Record<ReportSectionKey, string>>>(() =>
    Object.fromEntries((existing?.sections ?? []).map((row) => [row.section, row.body])),
  );
  const save = useLeadershipMutation<ReportInput, Report>(existing ? "PATCH" : "POST", () =>
    existing ? `/reports/${existing.id}` : "/reports",
  );
  const termLabel = [academicPeriod.selectedYear?.name, academicPeriod.selectedTerm?.name]
    .filter(Boolean)
    .join(" · ");

  function submit() {
    const term =
      linkTerm && existing?.termId
        ? { academicYearId: existing.academicYearId, termId: existing.termId }
        : linkTerm && termAvailable
          ? { academicYearId: academicPeriod.selectedYearId, termId: academicPeriod.selectedTermId }
          : { academicYearId: null, termId: null };
    save.mutate(
      {
        ...term,
        periodFrom: from,
        periodTo: to,
        supersedesReportId: existing?.supersedesReportId ?? null,
        sections,
      },
      { onSuccess: (report) => onSaved(report.id) },
    );
  }

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4 p-4">
        <h3 className="text-base font-semibold">{existing ? "Edit draft report" : "New report"}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <InputField label="Period from" onChange={setFrom} type="date" value={from} />
          <InputField label="Period to" onChange={setTo} type="date" value={to} />
        </div>
        {(termAvailable || existing?.termId) && (
          <label className="flex items-center gap-2 text-sm">
            <input
              checked={linkTerm}
              onChange={(event) => setLinkTerm(event.target.checked)}
              type="checkbox"
            />
            Link to{" "}
            {existing?.termId && !termAvailable ? "its term" : termLabel || "the selected term"}{" "}
            (adds the term's assessment counts when submitted)
          </label>
        )}
        {reportSections.map((section) => (
          <TextField
            hint={section.hint}
            key={section.key}
            label={section.label}
            maxLength={4000}
            onChange={(value) => setSections((current) => ({ ...current, [section.key]: value }))}
            value={sections[section.key] ?? ""}
          />
        ))}
        <MutationError error={save.error} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={save.isPending} onClick={submit} type="button">
            Save draft
          </Button>
          <Button onClick={onCancel} type="button" variant="outline">
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Figures({ figures }: { figures: unknown }) {
  if (typeof figures !== "object" || figures === null) return null;
  const value = figures as {
    delegatedTasks?: { open?: number; inProgress?: number; overdue?: number };
    attendance?: { studentDaily?: Record<string, number>; staffDaily?: Record<string, number> };
    assessments?: { byStatus?: Record<string, number> };
  };
  const counts = (record?: Record<string, number>) =>
    record && Object.keys(record).length > 0
      ? Object.entries(record)
          .map(([status, total]) => `${status.toLowerCase().replace(/_/g, " ")} ${total}`)
          .join(", ")
      : "none recorded";
  return (
    <section aria-label="Figures captured at submission" className="space-y-1 text-sm">
      <h4 className="font-semibold">Figures captured at submission</h4>
      <ul className="list-disc pl-5">
        {value.delegatedTasks && (
          <li>
            Delegated tasks: {value.delegatedTasks.open ?? 0} open,{" "}
            {value.delegatedTasks.inProgress ?? 0} in progress, {value.delegatedTasks.overdue ?? 0}{" "}
            overdue
          </li>
        )}
        {value.attendance && (
          <>
            <li>Student daily attendance: {counts(value.attendance.studentDaily)}</li>
            <li>Staff daily attendance: {counts(value.attendance.staffDaily)}</li>
          </>
        )}
        {value.assessments && <li>Term assessments: {counts(value.assessments.byStatus)}</li>}
      </ul>
    </section>
  );
}

function ReportDetail({
  reportId,
  canSubmit,
  canReview,
  onEdit,
  onClose,
}: {
  reportId: string;
  canSubmit: boolean;
  canReview: boolean;
  onEdit: (report: Report) => void;
  onClose: () => void;
}) {
  const report = useLeadershipRecord<Report>(`/reports/${reportId}`);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState("");
  const submit = useLeadershipMutation<void, Report>(
    "POST",
    () => `/reports/${reportId}/submit`,
    () => undefined,
  );
  const entry = useLeadershipMutation<{ kind: ReportEntry["kind"]; body: string | null }, Report>(
    "POST",
    () => `/reports/${reportId}/entries`,
  );

  if (report.isError) return <RequestError error={report.error} />;
  if (report.isPending) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading report...
      </p>
    );
  }
  const data = report.data;
  const isAuthor = data.viewerIsAuthor;
  const open = data.status === "SUBMITTED" || data.status === "FOLLOW_UP_REQUESTED";
  const send = (kind: ReportEntry["kind"]) =>
    entry.mutate(
      { kind, body: text.trim() ? text.trim() : null },
      { onSuccess: () => setText("") },
    );

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">
            Report for {day(data.periodFrom)} to {day(data.periodTo)}
          </h3>
          <StatusBadge status={data.status} />
          <Button className="ml-auto" onClick={onClose} size="sm" type="button" variant="ghost">
            Back to reports
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          By {data.author.name}
          {data.submittedAt ? `, submitted ${day(data.submittedAt)}` : ", not yet submitted"}
        </p>
        {data.sections.length === 0 ? (
          <p className="text-sm text-muted-foreground">No section has been written yet.</p>
        ) : (
          data.sections.map((section) => (
            <section className="space-y-1" key={section.section}>
              <h4 className="text-sm font-semibold">
                {reportSections.find((row) => row.key === section.section)?.label ??
                  section.section}
              </h4>
              <p className="whitespace-pre-wrap text-sm">{section.body}</p>
            </section>
          ))
        )}
        {data.outstandingTasks.length > 0 && (
          <section aria-label="Outstanding delegated tasks" className="space-y-1 text-sm">
            <h4 className="font-semibold">
              Outstanding delegated tasks
              {data.status === "DRAFT" ? " (current)" : " (at submission)"}
            </h4>
            <ul className="list-disc pl-5">
              {data.outstandingTasks.map((task) => (
                <li key={task.id}>
                  {task.title} ({task.status === "OPEN" ? "open" : "in progress"}
                  {task.dueOn ? `, due ${day(task.dueOn)}` : ""})
                </li>
              ))}
            </ul>
          </section>
        )}
        <Figures figures={data.figures} />
        <Timeline
          items={data.entries.map((row) => ({
            id: row.id,
            heading: `${entryHeadings[row.kind]} by ${row.author.name}`,
            body: row.body,
            at: row.createdAt,
          }))}
          label="Review history"
        />

        {isAuthor && canSubmit && data.status === "DRAFT" && (
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => onEdit(data)} type="button" variant="outline">
              Edit draft
            </Button>
            {confirming ? (
              <>
                <span className="text-sm">A submitted report cannot be changed.</span>
                <Button disabled={submit.isPending} onClick={() => submit.mutate()} type="button">
                  Confirm submission
                </Button>
                <Button onClick={() => setConfirming(false)} type="button" variant="ghost">
                  Not yet
                </Button>
              </>
            ) : (
              <Button onClick={() => setConfirming(true)} type="button">
                Submit to the Headteacher
              </Button>
            )}
            <MutationError error={submit.error} />
          </div>
        )}

        {isAuthor && canSubmit && data.status === "FOLLOW_UP_REQUESTED" && (
          <div className="space-y-2">
            <TextField label="Your follow-up" maxLength={2000} onChange={setText} value={text} />
            <Button
              disabled={entry.isPending || !text.trim()}
              onClick={() => send("FOLLOW_UP_PROVIDED")}
              type="button"
            >
              Send follow-up
            </Button>
          </div>
        )}

        {!isAuthor && canReview && open && (
          <div className="space-y-2">
            <TextField label="Your response" maxLength={2000} onChange={setText} value={text} />
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={entry.isPending || !text.trim()}
                onClick={() => send("RESPONSE")}
                type="button"
              >
                Send response
              </Button>
              <Button
                disabled={entry.isPending || !text.trim() || data.status === "FOLLOW_UP_REQUESTED"}
                onClick={() => send("FOLLOW_UP_REQUESTED")}
                type="button"
                variant="outline"
              >
                Request follow-up
              </Button>
              <Button
                disabled={entry.isPending}
                onClick={() => send("CLOSED")}
                type="button"
                variant="outline"
              >
                Close report
              </Button>
            </div>
          </div>
        )}
        <MutationError error={entry.error} />
      </CardContent>
    </Card>
  );
}

export function ReportsPanel({
  canSubmit,
  canReview,
  academicPeriod,
}: {
  canSubmit: boolean;
  canReview: boolean;
  academicPeriod: AcademicPeriodSelection;
}) {
  const [view, setView] = useState<
    | { kind: "list" }
    | { kind: "new" }
    | { kind: "edit"; report: Report }
    | { kind: "open"; id: string }
  >({ kind: "list" });
  const mine = useLeadershipList<ReportSummary>("/reports", { scope: "mine" }, canSubmit);
  const submitted = useLeadershipList<ReportSummary>("/reports", { scope: "submitted" }, canReview);

  if (view.kind === "new" || view.kind === "edit") {
    return (
      <ReportForm
        academicPeriod={academicPeriod}
        existing={view.kind === "edit" ? view.report : undefined}
        onCancel={() => setView({ kind: "list" })}
        onSaved={(id) => setView({ kind: "open", id })}
      />
    );
  }
  if (view.kind === "open") {
    return (
      <ReportDetail
        canReview={canReview}
        canSubmit={canSubmit}
        onClose={() => setView({ kind: "list" })}
        onEdit={(report) => setView({ kind: "edit", report })}
        reportId={view.id}
      />
    );
  }
  return (
    <div className="space-y-6">
      {canSubmit && (
        <>
          <Button onClick={() => setView({ kind: "new" })} type="button">
            Prepare a new report
          </Button>
          <ReportList
            empty="You have not prepared a report yet."
            error={mine.error}
            isPending={mine.isPending}
            items={mine.data?.data ?? []}
            onOpen={(id) => setView({ kind: "open", id })}
            title="Your reports"
          />
        </>
      )}
      {canReview && (
        <ReportList
          empty="No report has been submitted to you yet."
          error={submitted.error}
          isPending={submitted.isPending}
          items={(submitted.data?.data ?? []).filter((report) => !report.viewerIsAuthor)}
          onOpen={(id) => setView({ kind: "open", id })}
          title="Reports submitted for review"
        />
      )}
    </div>
  );
}
