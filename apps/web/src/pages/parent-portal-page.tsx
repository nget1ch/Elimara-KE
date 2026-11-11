import { Users, WalletCards } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { ParentChildAttendanceSection } from "@/components/dashboard/parent-child-attendance-section";
import { RoleDashboardLayout } from "@/components/dashboard/role-dashboard-layout";
import { FormField } from "@/components/students/form-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { ApiClientError } from "@/lib/api/client";
import {
  hasParentPortalAccess,
  type LinkedChild,
  useChildAttendance,
  useChildFeeBalance,
  useLinkedChildren,
} from "@/lib/api/parent-portal";

const pageSize = 25;
const controlClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Capabilities the current backend contract does not supply to a parent. */
export const parentPortalUnavailableCapabilities = [
  "Examination results and academic progress: published results exist, but a parent cannot yet list the academic years and terms the results request requires.",
  "Payment and charge history: only fee totals are available to parents, not individual charges, payments or receipts.",
  "School announcements and messages: no announcement or messaging API is available to parents.",
  "Timetable, class and subjects: no parent-scoped timetable or placement details are provided.",
] as const;

function childName(child: LinkedChild): string {
  return [child.givenName, child.middleName, child.familyName].filter(Boolean).join(" ");
}

function statusLabel(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

function isMissing(error: unknown, code: string): boolean {
  return error instanceof ApiClientError && error.status === 404 && error.code === code;
}

export function ParentPortalPage() {
  const { school } = useAuth();
  if (!hasParentPortalAccess(school?.permissions)) {
    return (
      <UnauthorizedState
        description="This account does not have parent portal access in the selected school."
        title="Parent portal unavailable"
      />
    );
  }
  return <ParentPortal />;
}

function ParentPortal() {
  const children = useLinkedChildren(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (children.isPending) return <LoadingState message="Loading your linked children..." />;
  if (children.error) {
    if (isMissing(children.error, "NOT_FOUND")) {
      return (
        <EmptyState
          description="This server does not provide the parent portal yet."
          title="Parent portal not available yet"
        />
      );
    }
    if (children.error instanceof ApiClientError && children.error.status === 403) {
      return (
        <UnauthorizedState
          description="The server did not allow access to the parent portal for this account."
          title="Parent portal unavailable"
        />
      );
    }
    return (
      <ErrorState
        message="Your linked children could not be loaded."
        onRetry={() => void children.refetch()}
      />
    );
  }

  const linked = children.data.data;
  // Only an ID returned by the server for this session can be selected.
  const selected = linked.find((child) => child.id === selectedId) ?? linked[0] ?? null;

  return (
    <RoleDashboardLayout
      description="Information about the children linked to your account by the school."
      emptyModulesMessage="Parent accounts use only the views on this page."
      icon={Users}
      moduleSectionTitle="School modules"
      modules={[]}
      title="Parent portal"
      unavailableCapabilities={parentPortalUnavailableCapabilities}
      welcomeMessage="Your children"
    >
      {linked.length === 0 || !selected ? (
        <EmptyState
          description="No children are linked to your account in this school. Ask the school office to link your children."
          title="No linked children"
        />
      ) : (
        <div className="grid gap-4">
          {linked.length > 1 ? (
            <nav aria-label="Linked children" className="flex flex-wrap gap-2">
              {linked.map((child) => (
                <Button
                  aria-pressed={child.id === selected.id}
                  key={child.id}
                  onClick={() => setSelectedId(child.id)}
                  variant={child.id === selected.id ? "default" : "outline"}
                >
                  {childName(child)}
                </Button>
              ))}
            </nav>
          ) : null}
          <ChildView
            child={selected}
            key={selected.id}
            onUnlinked={() => void children.refetch()}
          />
        </div>
      )}
    </RoleDashboardLayout>
  );
}

function ChildView({ child, onUnlinked }: { child: LinkedChild; onUnlinked: () => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <section
        aria-labelledby="child-profile-heading"
        className="min-w-0 sm:col-span-1 xl:col-span-2"
      >
        <Card className="h-full shadow-none">
          <CardHeader className="pb-3">
            <h2 className="text-base font-semibold leading-6" id="child-profile-heading">
              Profile
            </h2>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" value={childName(child)} />
              <Field label="Admission number" value={child.admissionNumber} />
              <Field label="Enrollment status" value={statusLabel(child.status)} />
            </dl>
          </CardContent>
        </Card>
      </section>
      <ChildFeeBalanceCard child={child} onUnlinked={onUnlinked} />
      <ChildAttendancePanel child={child} onUnlinked={onUnlinked} />
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{value}</dd>
    </div>
  );
}

function UnlinkedNotice({ onUnlinked }: { onUnlinked: () => void }) {
  return (
    <EmptyState
      action={
        <Button onClick={onUnlinked} size="sm" variant="outline">
          Refresh children
        </Button>
      }
      description="This child is no longer linked to your account."
      title="Child not available"
    />
  );
}

function ChildFeeBalanceCard({
  child,
  onUnlinked,
}: {
  child: LinkedChild;
  onUnlinked: () => void;
}) {
  const balance = useChildFeeBalance(child.id);
  return (
    <section aria-labelledby="child-fees-heading" className="min-w-0">
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h2
            className="flex items-center gap-2 text-base font-semibold leading-6"
            id="child-fees-heading"
          >
            <WalletCards aria-hidden="true" className="size-4 text-muted-foreground" />
            Fee balance
          </h2>
        </CardHeader>
        <CardContent>
          {balance.isPending ? (
            <LoadingState message="Loading fee balance..." />
          ) : isMissing(balance.error, "RECORD_NOT_FOUND") ? (
            <p className="text-sm text-muted-foreground">
              No fee account has been opened for {child.givenName}.
            </p>
          ) : balance.error ? (
            <ErrorState
              message="The fee balance could not be loaded."
              onRetry={() => void balance.refetch()}
            />
          ) : (
            <div className="space-y-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Outstanding</p>
                <p className="text-2xl font-semibold">{balance.data.data.outstandingCharges}</p>
              </div>
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Total charged" value={balance.data.data.totalCharges} />
                <Field label="Total paid" value={balance.data.data.totalPayments} />
                <Field label="Unapplied credit" value={balance.data.data.unappliedCredit} />
              </dl>
              {Number(balance.data.data.outstandingCharges) <= 0 ? (
                <Badge variant="secondary">No balance due</Badge>
              ) : null}
            </div>
          )}
          {/* A removed link also surfaces here as 404; offer a refresh of the child list. */}
          {isMissing(balance.error, "RECORD_NOT_FOUND") ? (
            <Button className="mt-3 px-0" onClick={onUnlinked} size="sm" variant="link">
              Refresh children
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}

function ChildAttendancePanel({
  child,
  onUnlinked,
}: {
  child: LinkedChild;
  onUnlinked: () => void;
}) {
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [offset, setOffset] = useState(0);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const attendance = useChildAttendance(child.id, { limit: pageSize, offset, ...range });

  function applyRange(event: FormEvent) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setRangeError("The start date must be on or before the end date.");
      return;
    }
    setRangeError(null);
    setOffset(0);
    setRange({
      ...(draft.from ? { from: draft.from } : {}),
      ...(draft.to ? { to: draft.to } : {}),
    });
  }

  const total = attendance.data?.meta.total ?? 0;
  const items = attendance.data?.data ?? [];

  return (
    <div className="grid min-w-0 gap-3 sm:col-span-2 xl:col-span-3">
      <form
        aria-label="Attendance date range"
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        noValidate
        onSubmit={applyRange}
      >
        <FormField id="child-attendance-from" label="From">
          <input
            className={controlClassName}
            id="child-attendance-from"
            onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
            type="date"
            value={draft.from}
          />
        </FormField>
        <FormField id="child-attendance-to" label="To">
          <input
            className={controlClassName}
            id="child-attendance-to"
            onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
            type="date"
            value={draft.to}
          />
        </FormField>
        <Button type="submit" variant="outline">
          Apply dates
        </Button>
        {rangeError ? (
          <p className="text-sm text-destructive sm:col-span-3" role="alert">
            {rangeError}
          </p>
        ) : null}
      </form>

      {attendance.isPending ? (
        <LoadingState message="Loading attendance..." />
      ) : isMissing(attendance.error, "RECORD_NOT_FOUND") ? (
        <UnlinkedNotice onUnlinked={onUnlinked} />
      ) : attendance.error ? (
        <ErrorState
          message="Attendance could not be loaded."
          onRetry={() => void attendance.refetch()}
        />
      ) : (
        <>
          <ParentChildAttendanceSection
            linkedChildren={[
              {
                childKey: child.id,
                childName: childName(child),
                attendance: {
                  state: "available",
                  summary: null,
                  records: items.map((item, index) => ({
                    key: `${item.date}-${item.type}-${offset + index}`,
                    date: item.type === "STUDENT_LESSON" ? `${item.date} (lesson)` : item.date,
                    status: statusLabel(item.status),
                  })),
                },
              },
            ]}
          />
          {total > 0 ? (
            <nav
              aria-label="Attendance pages"
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <p className="text-muted-foreground">
                Showing {offset + 1}–{offset + items.length} of {total}
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0}
                  onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offset + items.length >= total}
                  onClick={() => setOffset((current) => current + pageSize)}
                  size="sm"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
