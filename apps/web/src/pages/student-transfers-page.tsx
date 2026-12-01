import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Check, CircleX, Search, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { RequestError, RequestLoading } from "@/components/api/request-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { UnauthorizedState } from "@/components/ui/data-states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api/client";
import { useSchoolData, useSchoolList } from "@/lib/api/school-data";

type TransferType = "INTERNAL" | "INTER_SCHOOL";
type TransferStatus = "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | "CANCELLED";
type TransferBranch = { id: string; name: string; permissions: string[] };
type TransferEvent = {
  id: string;
  side: "source" | "destination";
  actorUserId: string;
  fromStatus: TransferStatus | null;
  toStatus: TransferStatus;
  action: string;
  reason: string | null;
  occurredAt: string;
};
type StudentTransfer = {
  id: string;
  type: TransferType;
  status: TransferStatus;
  reason: string;
  effectiveDate: string;
  sourceSchoolName: string;
  student: {
    id?: string;
    givenName: string;
    middleName: string | null;
    familyName: string;
    dateOfBirth: string | null;
  };
  sourceSchoolId?: string;
  sourcePlacementId?: string;
  sourceBranchId?: string | null;
  destinationSchoolId?: string;
  destinationBranchId?: string | null;
  destinationAcademicYearId?: string | null;
  destinationClassId?: string | null;
  destinationStreamId?: string | null;
  destinationAccepted?: boolean;
  approvedAt: string | null;
  destinationAcceptedAt: string | null;
  completedAt: string | null;
  events: TransferEvent[];
};
type StudentOption = {
  id: string;
  admissionNumber: string;
  givenName: string;
  familyName: string;
};
type AcademicYearOption = { id: string; name: string };
type ClassOption = { id: string; academicYearId: string; name: string };
type StreamOption = { id: string; classId: string; name: string };
type DialogIntent =
  | { kind: "internal" }
  | { kind: "outgoing" }
  | { kind: "review"; transfer: StudentTransfer; action: "approve" | "reject" }
  | { kind: "incoming"; transfer: StudentTransfer; action: "accept" | "reject" }
  | { kind: "complete"; transfer: StudentTransfer }
  | { kind: "cancel"; transfer: StudentTransfer };

const transferPermissions = {
  read: "students.transfer.read",
  internalInitiate: "students.transfer.internal.initiate",
  internalReview: "students.transfer.internal.review",
  outgoingInitiate: "students.transfer.outgoing.initiate",
  outgoingReview: "students.transfer.outgoing.review",
  incomingReview: "students.transfer.incoming.review",
  complete: "students.transfer.complete",
  cancel: "students.transfer.cancel",
} as const;

const statusLabels: Record<TransferStatus, string> = {
  PENDING: "Pending review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

const inputClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function StudentTransfersPage() {
  const { school, user } = useAuth();
  const queryClient = useQueryClient();
  const schoolPermissions = new Set(school?.permissions ?? []);
  const canReadSchool = schoolPermissions.has(transferPermissions.read);
  const canReadStudents = schoolPermissions.has("students.profile.read");
  const canReadConfiguration = schoolPermissions.has("academics.configuration.read");
  const [activeBranchId, setActiveBranchId] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [intent, setIntent] = useState<DialogIntent | null>(null);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentId, setStudentId] = useState("");
  const [destinationSchoolId, setDestinationSchoolId] = useState("");
  const [destinationBranchId, setDestinationBranchId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [streamId, setStreamId] = useState("");
  const [reason, setReason] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayDate());
  const [decisionReason, setDecisionReason] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const branchesQuery = useSchoolData<{ data: TransferBranch[] }>("/student-transfers/branches");
  const branches = branchesQuery.data?.data ?? [];
  const activeBranch = branches.find((branch) => branch.id === activeBranchId);
  const branchScoped = activeBranchId !== "all" && Boolean(activeBranch);
  const listPath = branchScoped
    ? `/branches/${encodeURIComponent(activeBranchId)}/student-transfers`
    : "/student-transfers";
  const listEnabled =
    activeBranchId === "all"
      ? canReadSchool
      : Boolean(activeBranch?.permissions.includes(transferPermissions.read));
  const listQuery = useSchoolList<StudentTransfer>(
    listPath,
    {
      limit: 25,
      offset,
      ...(typeFilter !== "all" ? { type: typeFilter } : {}),
      ...(statusFilter !== "all" ? { status: statusFilter } : {}),
      ...(search.trim() ? { q: search.trim() } : {}),
    },
    { enabled: listEnabled },
  );
  const countPath = listPath;
  const totalCount = useSchoolList<StudentTransfer>(
    countPath,
    { limit: 1, offset: 0 },
    { enabled: listEnabled },
  );
  const pendingCount = useSchoolList<StudentTransfer>(
    countPath,
    { limit: 1, offset: 0, status: "PENDING" },
    { enabled: listEnabled },
  );
  const approvedCount = useSchoolList<StudentTransfer>(
    countPath,
    { limit: 1, offset: 0, status: "APPROVED" },
    { enabled: listEnabled },
  );
  const completedCount = useSchoolList<StudentTransfer>(
    countPath,
    { limit: 1, offset: 0, status: "COMPLETED" },
    { enabled: listEnabled },
  );
  const rejectedCount = useSchoolList<StudentTransfer>(
    countPath,
    { limit: 1, offset: 0, status: "REJECTED" },
    { enabled: listEnabled },
  );
  const cancelledCount = useSchoolList<StudentTransfer>(
    countPath,
    { limit: 1, offset: 0, status: "CANCELLED" },
    { enabled: listEnabled },
  );

  const studentsQuery = useSchoolList<StudentOption>(
    "/students",
    {
      limit: 25,
      offset: 0,
      q: studentSearch.trim() || undefined,
      status: "ACTIVE",
      sortBy: "familyName",
      sortOrder: "asc",
    },
    {
      enabled: canReadStudents && Boolean(intent && ["internal", "outgoing"].includes(intent.kind)),
    },
  );
  const yearsQuery = useSchoolList<AcademicYearOption>(
    "/academic-years",
    { limit: 100, offset: 0, status: "ACTIVE" },
    {
      enabled:
        canReadConfiguration &&
        Boolean(intent && (intent.kind === "internal" || intent.kind === "incoming")),
    },
  );
  const classesQuery = useSchoolList<ClassOption>(
    "/classes",
    { limit: 100, offset: 0, academicYearId, status: "ACTIVE" },
    {
      enabled:
        canReadConfiguration &&
        Boolean(academicYearId) &&
        Boolean(intent && (intent.kind === "internal" || intent.kind === "incoming")),
    },
  );
  const streamsQuery = useSchoolList<StreamOption>(
    "/streams",
    { limit: 100, offset: 0, classId, status: "ACTIVE" },
    {
      enabled:
        canReadConfiguration &&
        Boolean(classId) &&
        Boolean(intent && (intent.kind === "internal" || intent.kind === "incoming")),
    },
  );
  const mutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      apiRequest<{ data: StudentTransfer }>(path, { method: "POST", ...(body ? { body } : {}) }),
    onMutate: () => setSuccessMessage(null),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["school-data", school?.id] });
      setIntent(null);
      resetForm();
      setSuccessMessage("Transfer action completed successfully.");
    },
  });

  const countQueries = [
    totalCount,
    pendingCount,
    approvedCount,
    completedCount,
    rejectedCount,
    cancelledCount,
  ];
  const countsLoading = countQueries.some((query) => query.isPending);
  const countsError = countQueries.find((query) => query.isError)?.error ?? null;
  const transferItems = listQuery.data?.data ?? [];
  const pageMeta = listQuery.data?.meta;
  const offsetEnd = pageMeta ? Math.min(pageMeta.offset + pageMeta.limit, pageMeta.total) : 0;
  const canStartInternal =
    canReadStudents &&
    canReadConfiguration &&
    (branches.some((branch) => branch.permissions.includes(transferPermissions.internalInitiate)) ||
      schoolPermissions.has(transferPermissions.internalInitiate));
  const canStartOutgoing =
    canReadStudents &&
    (branches.some((branch) => branch.permissions.includes(transferPermissions.outgoingInitiate)) ||
      schoolPermissions.has(transferPermissions.outgoingInitiate));

  useEffect(() => {
    if (activeBranchId !== "all" && !branches.some((branch) => branch.id === activeBranchId)) {
      setActiveBranchId("all");
      setOffset(0);
    }
  }, [activeBranchId, branches]);

  useEffect(() => {
    if (!canReadSchool && activeBranchId === "all" && branches.length > 0) {
      const readableBranch = branches.find((branch) =>
        branch.permissions.includes(transferPermissions.read),
      );
      if (readableBranch) setActiveBranchId(readableBranch.id);
    }
  }, [activeBranchId, branches, canReadSchool]);

  const classOptions = classesQuery.data?.data ?? [];
  const yearOptions = yearsQuery.data?.data ?? [];
  const streamOptions = streamsQuery.data?.data ?? [];

  function resetForm() {
    setStudentSearch("");
    setStudentId("");
    setDestinationSchoolId("");
    setDestinationBranchId("");
    setAcademicYearId("");
    setClassId("");
    setStreamId("");
    setReason("");
    setEffectiveDate(todayDate());
    setDecisionReason("");
  }

  function canDo(permission: string, branchId?: string | null) {
    if (branchId) {
      return branches.some(
        (branch) => branch.id === branchId && branch.permissions.includes(permission),
      );
    }
    return schoolPermissions.has(permission);
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!school || !intent || !studentId) return;
    const body =
      intent.kind === "internal"
        ? {
            studentId,
            destinationBranchId: destinationBranchId || null,
            destinationAcademicYearId: academicYearId,
            destinationClassId: classId,
            destinationStreamId: streamId || null,
            reason,
            effectiveDate,
          }
        : {
            studentId,
            destinationSchoolId,
            reason,
            effectiveDate,
          };
    mutation.mutate({
      path: `/schools/${encodeURIComponent(school.id)}/student-transfers/${intent.kind}`,
      body,
    });
  }

  function submitIntent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!school || !intent || intent.kind === "internal" || intent.kind === "outgoing") return;
    const base = `/schools/${encodeURIComponent(school.id)}/student-transfers/${encodeURIComponent(intent.transfer.id)}`;
    if (intent.kind === "review") {
      mutation.mutate({
        path: `${base}/${intent.transfer.type === "INTERNAL" ? "internal-review" : "outgoing-review"}`,
        body: { action: intent.action, ...(decisionReason ? { decisionReason } : {}) },
      });
    } else if (intent.kind === "incoming") {
      mutation.mutate({
        path: `${base}/incoming-review`,
        body: {
          action: intent.action,
          ...(intent.action === "accept"
            ? {
                destinationBranchId: destinationBranchId || null,
                destinationAcademicYearId: academicYearId,
                destinationClassId: classId,
                destinationStreamId: streamId || null,
              }
            : {}),
          ...(decisionReason ? { decisionReason } : {}),
        },
      });
    } else if (intent.kind === "cancel") {
      mutation.mutate({ path: `${base}/cancel`, body: { reason: decisionReason } });
    } else {
      mutation.mutate({ path: `${base}/complete` });
    }
  }

  function beginIntent(nextIntent: DialogIntent) {
    resetForm();
    mutation.reset();
    setIntent(nextIntent);
  }

  const visibleBranches = branches.filter((branch) =>
    branch.permissions.includes(transferPermissions.read),
  );
  const hasReadAccess =
    canReadSchool || Boolean(activeBranch?.permissions.includes(transferPermissions.read));

  if (branchesQuery.isPending) {
    return (
      <>
        <PageHeader
          description="Review and manage internal and inter-school student transfers."
          title="Student Transfers"
        />
        <RequestLoading />
      </>
    );
  }

  if (branchesQuery.isError) {
    return (
      <>
        <PageHeader
          description="Review and manage internal and inter-school student transfers."
          title="Student Transfers"
        />
        <div className="space-y-3">
          <RequestError error={branchesQuery.error} />
          <Button onClick={() => void branchesQuery.refetch()} variant="outline">
            Retry
          </Button>
        </div>
      </>
    );
  }

  if (!hasReadAccess) {
    return (
      <>
        <PageHeader
          description="Review and manage internal and inter-school student transfers."
          title="Student Transfers"
        />
        <UnauthorizedState
          description="Transfer records require students.transfer.read at the current school or branch. Transfer permissions are assigned separately."
          title="Transfer access unavailable"
        />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        description="Review internal placement changes and source/destination school transfer requests."
        title="Student Transfers"
      />
      {successMessage && (
        <p
          aria-live="polite"
          className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm"
        >
          {successMessage}
        </p>
      )}

      <section aria-label="Transfer counts" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Total", totalCount.data?.meta.total],
          ["Pending", pendingCount.data?.meta.total],
          ["Approved", approvedCount.data?.meta.total],
          ["Completed", completedCount.data?.meta.total],
          ["Rejected", rejectedCount.data?.meta.total],
          ["Cancelled", cancelledCount.data?.meta.total],
        ].map(([label, total]) => (
          <Card className="shadow-none" key={label}>
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="mt-1 text-2xl font-semibold" aria-live="polite">
                {countsLoading ? "…" : countsError ? "Unavailable" : (total ?? 0)}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>
      {countsError && (
        <div className="space-y-2">
          <RequestError error={countsError} />
          <Button
            onClick={() => void Promise.all(countQueries.map((query) => query.refetch()))}
            variant="outline"
          >
            Retry counts
          </Button>
        </div>
      )}
      {!canReadConfiguration &&
        (schoolPermissions.has(transferPermissions.incomingReview) ||
          branches.some((branch) =>
            branch.permissions.includes(transferPermissions.incomingReview),
          )) && (
          <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
            Incoming transfers can be reviewed where permitted. Accepting one also requires academic
            configuration read access to select its receiving placement.
          </p>
        )}

      {(canStartInternal || canStartOutgoing) && (
        <section aria-label="Transfer actions" className="flex flex-wrap gap-2">
          {canStartInternal && (
            <Button onClick={() => beginIntent({ kind: "internal" })}>
              <ArrowLeftRight aria-hidden="true" />
              Initiate internal transfer
            </Button>
          )}
          {canStartOutgoing && (
            <Button onClick={() => beginIntent({ kind: "outgoing" })} variant="outline">
              <ArrowLeftRight aria-hidden="true" />
              Initiate outgoing transfer
            </Button>
          )}
          {canReadStudents && (
            <Button asChild variant="outline">
              <Link to="/students">Open Student Register</Link>
            </Button>
          )}
        </section>
      )}

      <Card className="shadow-none">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="relative block">
              <span className="sr-only">Search transfer records</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                className={`${inputClass} pl-9`}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setOffset(0);
                }}
                placeholder="Student name, school, or reason"
                type="search"
                value={search}
              />
            </label>
            {canReadSchool && (
              <label>
                <span className="sr-only">Filter by branch</span>
                <select
                  className={inputClass}
                  onChange={(event) => {
                    setActiveBranchId(event.target.value);
                    setOffset(0);
                  }}
                  value={activeBranchId}
                >
                  <option value="all">All school transfers</option>
                  {visibleBranches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span className="sr-only">Filter by transfer type</span>
              <select
                className={inputClass}
                onChange={(event) => {
                  setTypeFilter(event.target.value);
                  setOffset(0);
                }}
                value={typeFilter}
              >
                <option value="all">All transfer types</option>
                <option value="INTERNAL">Internal</option>
                <option value="INTER_SCHOOL">Inter-school</option>
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by transfer status</span>
              <select
                className={inputClass}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setOffset(0);
                }}
                value={statusFilter}
              >
                <option value="all">All statuses</option>
                {Object.entries(statusLabels).map(([status, label]) => (
                  <option key={status} value={status}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {listQuery.isPending ? (
            <RequestLoading />
          ) : listQuery.isError ? (
            <div className="space-y-2">
              <RequestError error={listQuery.error} />
              <Button onClick={() => void listQuery.refetch()} variant="outline">
                Retry
              </Button>
            </div>
          ) : transferItems.length === 0 ? (
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              No transfers match these filters.
            </p>
          ) : (
            <div className="space-y-3">
              {transferItems.map((transfer) => {
                const isSource = Boolean(transfer.student.id);
                const canReview =
                  transfer.status === "PENDING" &&
                  isSource &&
                  canDo(
                    transfer.type === "INTERNAL"
                      ? transferPermissions.internalReview
                      : transferPermissions.outgoingReview,
                    transfer.sourceBranchId,
                  );
                // TD-9 Stage 2: whoever initiated an outgoing transfer cannot approve it. The
                // server enforces this; the page only avoids offering an action it would refuse.
                const initiatedByViewer =
                  transfer.type === "INTER_SCHOOL" &&
                  Boolean(user?.id) &&
                  transfer.events.some(
                    (event) => event.action === "INITIATED" && event.actorUserId === user?.id,
                  );
                const canReviewIncoming =
                  transfer.type === "INTER_SCHOOL" &&
                  transfer.status === "APPROVED" &&
                  !isSource &&
                  !transfer.destinationAcceptedAt &&
                  (transfer.destinationBranchId
                    ? canDo(transferPermissions.incomingReview, transfer.destinationBranchId)
                    : schoolPermissions.has(transferPermissions.incomingReview) ||
                      branches.some((branch) =>
                        branch.permissions.includes(transferPermissions.incomingReview),
                      ));
                const canAccept = canReviewIncoming && canReadConfiguration;
                const canComplete =
                  transfer.status === "APPROVED" &&
                  isSource &&
                  (transfer.type !== "INTER_SCHOOL" || Boolean(transfer.destinationAcceptedAt)) &&
                  canDo(transferPermissions.complete, transfer.sourceBranchId) &&
                  (transfer.type !== "INTERNAL" ||
                    canDo(transferPermissions.complete, transfer.destinationBranchId));
                const canCancel =
                  isSource &&
                  (transfer.status === "PENDING" || transfer.status === "APPROVED") &&
                  !transfer.destinationAcceptedAt &&
                  canDo(transferPermissions.cancel, transfer.sourceBranchId);
                return (
                  <article className="rounded-lg border p-4" key={transfer.id}>
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold">
                            {transfer.student.givenName}{" "}
                            {transfer.student.middleName ? `${transfer.student.middleName} ` : ""}
                            {transfer.student.familyName}
                          </h2>
                          <Badge
                            variant={
                              transfer.status === "REJECTED" || transfer.status === "CANCELLED"
                                ? "secondary"
                                : "outline"
                            }
                          >
                            {statusLabels[transfer.status]}
                          </Badge>
                          <Badge variant="outline">
                            {transfer.type === "INTERNAL" ? "Internal" : "Inter-school"}
                          </Badge>
                          {transfer.type === "INTER_SCHOOL" && (
                            <Badge variant="outline">{isSource ? "Outgoing" : "Incoming"}</Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {transfer.type === "INTERNAL"
                            ? "Within this school"
                            : isSource
                              ? "Outgoing from this school"
                              : `Incoming from ${transfer.sourceSchoolName}`}
                          {" · Effective "}
                          {transfer.effectiveDate}
                        </p>
                        <p className="text-sm">{transfer.reason}</p>
                        {transfer.destinationAcceptedAt && (
                          <p className="text-xs text-muted-foreground">Destination accepted</p>
                        )}
                        <details className="pt-1">
                          <summary className="cursor-pointer text-sm font-medium">
                            Transfer details and history
                          </summary>
                          <div className="mt-2 space-y-2 text-sm">
                            {transfer.type === "INTER_SCHOOL" &&
                              transfer.status === "APPROVED" &&
                              !transfer.destinationAcceptedAt && (
                                <p>Awaiting destination acceptance.</p>
                              )}
                            {transfer.destinationAcceptedAt && (
                              <p>Destination accepted and receiving placement selected.</p>
                            )}
                            <ol className="space-y-1 border-l pl-4">
                              {transfer.events.map((event) => (
                                <li key={event.id}>
                                  <span className="font-medium">{event.action}</span>
                                  <span className="text-muted-foreground">
                                    {" "}
                                    ·{" "}
                                    {event.side === "source" ? "Source staff" : "Destination staff"}{" "}
                                    · {new Date(event.occurredAt).toLocaleString()}
                                  </span>
                                  {event.reason && (
                                    <p className="text-muted-foreground">{event.reason}</p>
                                  )}
                                </li>
                              ))}
                            </ol>
                          </div>
                        </details>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {canReview && (
                          <>
                            {initiatedByViewer ? (
                              <p className="self-center text-xs text-muted-foreground">
                                You initiated this transfer, so another reviewer must approve it.
                              </p>
                            ) : (
                              <Button
                                onClick={() =>
                                  beginIntent({ kind: "review", transfer, action: "approve" })
                                }
                                size="sm"
                              >
                                <Check aria-hidden="true" /> Approve
                              </Button>
                            )}
                            <Button
                              onClick={() =>
                                beginIntent({ kind: "review", transfer, action: "reject" })
                              }
                              size="sm"
                              variant="outline"
                            >
                              <X aria-hidden="true" /> Reject
                            </Button>
                          </>
                        )}
                        {canAccept && (
                          <Button
                            onClick={() =>
                              beginIntent({ kind: "incoming", transfer, action: "accept" })
                            }
                            size="sm"
                          >
                            <Check aria-hidden="true" /> Accept and place
                          </Button>
                        )}
                        {canReviewIncoming && (
                          <>
                            <Button
                              onClick={() =>
                                beginIntent({ kind: "incoming", transfer, action: "reject" })
                              }
                              size="sm"
                              variant="outline"
                            >
                              <X aria-hidden="true" /> Reject
                            </Button>
                          </>
                        )}
                        {canComplete && (
                          <Button
                            onClick={() => beginIntent({ kind: "complete", transfer })}
                            size="sm"
                          >
                            Complete transfer
                          </Button>
                        )}
                        {canCancel && (
                          <Button
                            onClick={() => beginIntent({ kind: "cancel", transfer })}
                            size="sm"
                            variant="outline"
                          >
                            <CircleX aria-hidden="true" /> Cancel
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {pageMeta && pageMeta.total > 25 && (
            <div className="flex items-center justify-between border-t pt-3">
              <p className="text-sm text-muted-foreground">
                {pageMeta.offset + 1}–{offsetEnd} of {pageMeta.total}
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 25))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offsetEnd >= pageMeta.total}
                  onClick={() => setOffset(offset + 25)}
                  size="sm"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setIntent(null);
            resetForm();
          }
        }}
        open={Boolean(intent)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          {intent && (intent.kind === "internal" || intent.kind === "outgoing") ? (
            <form className="space-y-4" onSubmit={submitCreate}>
              <DialogHeader>
                <DialogTitle>
                  {intent.kind === "internal"
                    ? "Initiate internal transfer"
                    : "Initiate outgoing transfer"}
                </DialogTitle>
                <DialogDescription>
                  Source placement is loaded and checked by the server. No source branch ID is
                  accepted from the browser.
                </DialogDescription>
              </DialogHeader>
              {!canReadStudents ? (
                <UnauthorizedState
                  description="Student search requires students.profile.read."
                  title="Student search unavailable"
                />
              ) : (
                <>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">Search student</span>
                    <input
                      className={inputClass}
                      maxLength={100}
                      onChange={(event) => {
                        setStudentSearch(event.target.value);
                        setStudentId("");
                      }}
                      placeholder="Name or admission number"
                      type="search"
                      value={studentSearch}
                    />
                  </label>
                  {studentsQuery.isPending ? (
                    <RequestLoading />
                  ) : studentsQuery.isError ? (
                    <RetryableQueryError
                      error={studentsQuery.error}
                      label="student search"
                      onRetry={() => void studentsQuery.refetch()}
                    />
                  ) : (
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">Student record</span>
                      <select
                        className={inputClass}
                        onChange={(event) => setStudentId(event.target.value)}
                        required
                        value={studentId}
                      >
                        <option value="">Select a student</option>
                        {(studentsQuery.data?.data ?? []).map((student) => (
                          <option key={student.id} value={student.id}>
                            {student.admissionNumber} · {student.givenName} {student.familyName}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {intent.kind === "internal" ? (
                    <>
                      <PlacementFields
                        academicYearId={academicYearId}
                        branches={branches}
                        branchId={destinationBranchId}
                        classId={classId}
                        classes={classOptions}
                        canAssignUnassigned={schoolPermissions.has(
                          transferPermissions.internalInitiate,
                        )}
                        requiredBranchPermission={transferPermissions.internalInitiate}
                        onBranchChange={setDestinationBranchId}
                        onClassChange={(value) => {
                          setClassId(value);
                          setStreamId("");
                        }}
                        onStreamChange={setStreamId}
                        onYearChange={(value) => {
                          setAcademicYearId(value);
                          setClassId("");
                          setStreamId("");
                        }}
                        streamId={streamId}
                        streams={streamOptions}
                        years={yearOptions}
                      />
                      <PlacementQueryErrors
                        classesError={classesQuery.error}
                        onRetryClasses={() => void classesQuery.refetch()}
                        onRetryStreams={() => void streamsQuery.refetch()}
                        onRetryYears={() => void yearsQuery.refetch()}
                        streamsError={streamsQuery.error}
                        yearsError={yearsQuery.error}
                      />
                    </>
                  ) : (
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">Destination school UUID</span>
                      <input
                        className={inputClass}
                        onChange={(event) => setDestinationSchoolId(event.target.value)}
                        required
                        value={destinationSchoolId}
                      />
                      <span className="text-xs text-muted-foreground">
                        The API validates this ID without exposing a school directory.
                      </span>
                    </label>
                  )}
                  <ReasonFields
                    effectiveDate={effectiveDate}
                    onDateChange={setEffectiveDate}
                    onReasonChange={setReason}
                    reason={reason}
                  />
                </>
              )}
              <DialogFooter>
                <Button
                  disabled={
                    mutation.isPending ||
                    !studentId ||
                    !reason.trim() ||
                    !effectiveDate ||
                    (intent.kind === "outgoing" && !destinationSchoolId) ||
                    (intent.kind === "internal" && (!academicYearId || !classId))
                  }
                  type="submit"
                >
                  {mutation.isPending ? "Submitting…" : "Submit transfer request"}
                </Button>
              </DialogFooter>
              <RequestError error={mutation.error} />
            </form>
          ) : intent ? (
            <form className="space-y-4" onSubmit={submitIntent}>
              <DialogHeader>
                <DialogTitle>{dialogTitle(intent)}</DialogTitle>
                <DialogDescription>
                  {intent.kind === "incoming" && intent.action === "accept"
                    ? "Choose the destination placement. The receiving student record is created only when the source completes the accepted transfer."
                    : intent.kind === "complete"
                      ? "This consequential action changes placement records and, for an outgoing transfer, marks the source student transferred."
                      : "This action is recorded in immutable transfer history."}
                </DialogDescription>
              </DialogHeader>
              {intent.kind === "incoming" && intent.action === "accept" && (
                <>
                  <PlacementFields
                    academicYearId={academicYearId}
                    branches={branches}
                    branchId={destinationBranchId}
                    classId={classId}
                    classes={classOptions}
                    canAssignUnassigned={schoolPermissions.has(transferPermissions.incomingReview)}
                    requiredBranchPermission={transferPermissions.incomingReview}
                    onBranchChange={setDestinationBranchId}
                    onClassChange={(value) => {
                      setClassId(value);
                      setStreamId("");
                    }}
                    onStreamChange={setStreamId}
                    onYearChange={(value) => {
                      setAcademicYearId(value);
                      setClassId("");
                      setStreamId("");
                    }}
                    streamId={streamId}
                    streams={streamOptions}
                    years={yearOptions}
                  />
                  <PlacementQueryErrors
                    classesError={classesQuery.error}
                    onRetryClasses={() => void classesQuery.refetch()}
                    onRetryStreams={() => void streamsQuery.refetch()}
                    onRetryYears={() => void yearsQuery.refetch()}
                    streamsError={streamsQuery.error}
                    yearsError={yearsQuery.error}
                  />
                </>
              )}
              {(intent.kind === "review" && intent.action === "reject") ||
              (intent.kind === "incoming" && intent.action === "reject") ||
              intent.kind === "cancel" ? (
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">
                    {intent.kind === "cancel" ? "Cancellation reason" : "Decision reason"}
                  </span>
                  <textarea
                    className="min-h-24 w-full rounded-md border border-input bg-background p-3 text-sm"
                    maxLength={2000}
                    onChange={(event) => setDecisionReason(event.target.value)}
                    required
                    value={decisionReason}
                  />
                </label>
              ) : null}
              <DialogFooter>
                <Button
                  disabled={
                    mutation.isPending ||
                    (((intent.kind === "review" && intent.action === "reject") ||
                      (intent.kind === "incoming" && intent.action === "reject") ||
                      intent.kind === "cancel") &&
                      !decisionReason.trim()) ||
                    (intent.kind === "incoming" &&
                      intent.action === "accept" &&
                      (!academicYearId || !classId))
                  }
                  type="submit"
                >
                  {mutation.isPending ? "Saving…" : "Confirm"}
                </Button>
              </DialogFooter>
              <RequestError error={mutation.error} />
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlacementFields({
  academicYearId,
  branches,
  branchId,
  classId,
  classes,
  canAssignUnassigned,
  onBranchChange,
  onClassChange,
  onStreamChange,
  onYearChange,
  requiredBranchPermission,
  streamId,
  streams,
  years,
}: {
  academicYearId: string;
  branches: TransferBranch[];
  branchId: string;
  classId: string;
  classes: ClassOption[];
  canAssignUnassigned: boolean;
  onBranchChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onStreamChange: (value: string) => void;
  onYearChange: (value: string) => void;
  requiredBranchPermission: string;
  streamId: string;
  streams: StreamOption[];
  years: AcademicYearOption[];
}) {
  const assignableBranches = branches.filter((branch) =>
    branch.permissions.includes(requiredBranchPermission),
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Academic year</span>
        <select
          className={inputClass}
          onChange={(event) => onYearChange(event.target.value)}
          required
          value={academicYearId}
        >
          <option value="">Select year</option>
          {years.map((year) => (
            <option key={year.id} value={year.id}>
              {year.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Class</span>
        <select
          className={inputClass}
          disabled={!academicYearId}
          onChange={(event) => onClassChange(event.target.value)}
          required
          value={classId}
        >
          <option value="">Select class</option>
          {classes.map((record) => (
            <option key={record.id} value={record.id}>
              {record.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Stream (optional)</span>
        <select
          className={inputClass}
          disabled={!classId}
          onChange={(event) => onStreamChange(event.target.value)}
          value={streamId}
        >
          <option value="">No stream</option>
          {streams.map((stream) => (
            <option key={stream.id} value={stream.id}>
              {stream.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Receiving branch</span>
        <select
          className={inputClass}
          onChange={(event) => onBranchChange(event.target.value)}
          required={!canAssignUnassigned}
          value={branchId}
        >
          {canAssignUnassigned && <option value="">Unassigned branch</option>}
          {!canAssignUnassigned && <option value="">Select a branch</option>}
          {assignableBranches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function PlacementQueryErrors({
  classesError,
  onRetryClasses,
  onRetryStreams,
  onRetryYears,
  streamsError,
  yearsError,
}: {
  classesError: Error | null;
  onRetryClasses: () => void;
  onRetryStreams: () => void;
  onRetryYears: () => void;
  streamsError: Error | null;
  yearsError: Error | null;
}) {
  return (
    <>
      <RetryableQueryError error={yearsError} label="academic years" onRetry={onRetryYears} />
      <RetryableQueryError error={classesError} label="classes" onRetry={onRetryClasses} />
      <RetryableQueryError error={streamsError} label="streams" onRetry={onRetryStreams} />
    </>
  );
}

function RetryableQueryError({
  error,
  label,
  onRetry,
}: {
  error: Error | null;
  label: string;
  onRetry: () => void;
}) {
  if (!error) return null;
  return (
    <div className="space-y-2">
      <RequestError error={error} />
      <Button onClick={onRetry} size="sm" type="button" variant="outline">
        Retry {label}
      </Button>
    </div>
  );
}

function ReasonFields({
  effectiveDate,
  onDateChange,
  onReasonChange,
  reason,
}: {
  effectiveDate: string;
  onDateChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  reason: string;
}) {
  return (
    <>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Reason</span>
        <textarea
          className="min-h-24 w-full rounded-md border border-input bg-background p-3 text-sm"
          maxLength={2000}
          onChange={(event) => onReasonChange(event.target.value)}
          required
          value={reason}
        />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Effective date</span>
        <input
          className={inputClass}
          onChange={(event) => onDateChange(event.target.value)}
          required
          type="date"
          value={effectiveDate}
        />
      </label>
    </>
  );
}

function dialogTitle(intent: Exclude<DialogIntent, { kind: "internal" | "outgoing" }>) {
  if (intent.kind === "review")
    return intent.action === "approve" ? "Approve transfer" : "Reject transfer";
  if (intent.kind === "incoming")
    return intent.action === "accept" ? "Accept incoming transfer" : "Reject incoming transfer";
  if (intent.kind === "complete") return "Complete transfer";
  return "Cancel transfer";
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}
