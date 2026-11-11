import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, XCircle } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import { LibraryConfirmDialog } from "@/components/library/library-confirm-dialog";
import { LibraryBookReference } from "@/components/library/library-loan-workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { useSchoolList } from "@/lib/api/school-data";

type ReservationStatus = "QUEUED" | "READY" | "FULFILLED" | "CANCELLED" | "EXPIRED";

export type LibraryReservation = {
  id: string;
  itemId: string;
  copyId: string | null;
  studentId: string | null;
  staffId: string | null;
  status: ReservationStatus;
  readyAt: string | null;
  expiresAt: string | null;
  completedAt: string | null;
  createdAt: string;
  /** Derived by the API: a READY hold whose expiry has passed but is not yet reconciled. */
  expired: boolean;
  effectiveStatus: ReservationStatus;
};

type ReservationFilters = {
  status?: ReservationStatus;
  itemId?: string;
  studentId?: string;
  staffId?: string;
};

type CatalogTitle = { id: string; title: string; archivedAt: string | null };

const reservationsPath = "/library/reservations";
const pageSize = 25;
/** The API's maximum page size; queue positions are computed within the first page of a queue. */
const queuePageSize = 100;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const statusLabels: Record<ReservationStatus, string> = {
  QUEUED: "Queued",
  READY: "Ready for pickup",
  FULFILLED: "Fulfilled",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

/** The server reconciles an expired hold before cancelling, so an expired hold cannot be cancelled. */
function isCancellable(reservation: LibraryReservation) {
  return (
    !reservation.expired && (reservation.status === "QUEUED" || reservation.status === "READY")
  );
}

function reservationError(error: unknown, fallback: string) {
  if (!(error instanceof ApiClientError)) {
    return error instanceof Error ? error.message : fallback;
  }
  if (error.status === 403) return "The server denied this reservation action.";
  switch (error.code) {
    case "DUPLICATE":
      return "This borrower already has an active reservation for this book.";
    case "POLICY_NOT_CONFIGURED":
      return "The school Library policy must be configured before reservations can be made.";
    case "INVALID_RELATIONSHIP":
      return "The borrower must be one active Student or Staff profile in this school.";
    case "NOT_FOUND":
      return "The book or borrower could not be found in this school.";
    case "RECORD_NOT_FOUND":
      return "This reservation is no longer active. Refresh the list to see its current state.";
    default:
      return error.message || fallback;
  }
}

function useInvalidateReservations() {
  const { school } = useAuth();
  const queryClient = useQueryClient();
  return () =>
    school?.id
      ? queryClient.invalidateQueries({
          queryKey: ["school-data", school.id, reservationsPath],
        })
      : Promise.resolve();
}

export function LibraryReservationsWorkspace({
  canReadReservations,
  canManageReservations,
  canReadCatalog,
}: {
  canReadReservations: boolean;
  canManageReservations: boolean;
  canReadCatalog: boolean;
}) {
  const [offset, setOffset] = useState(0);
  const [statusInput, setStatusInput] = useState<"" | ReservationStatus>("");
  const [borrowerKind, setBorrowerKind] = useState<"student" | "staff">("student");
  const [borrowerIdInput, setBorrowerIdInput] = useState("");
  const [itemIdInput, setItemIdInput] = useState("");
  const [filters, setFilters] = useState<ReservationFilters>({});
  const [filterError, setFilterError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<LibraryReservation | null>(null);
  const [cancelError, setCancelError] = useState("");
  const [notice, setNotice] = useState("");
  const { school } = useAuth();
  const invalidateReservations = useInvalidateReservations();

  const reservationsQuery = useSchoolList<LibraryReservation>(
    reservationsPath,
    { limit: pageSize, offset, ...filters },
    { enabled: canReadReservations },
  );
  const reservations = reservationsQuery.data?.data ?? [];
  const total = reservationsQuery.data?.meta.total ?? 0;
  const hasFilters = Object.keys(filters).length > 0;

  const cancelMutation = useMutation({
    mutationFn: async (reservation: LibraryReservation) => {
      if (!school?.id) throw new Error("Select a school before cancelling a reservation.");
      const response = await apiRequest<{ data: LibraryReservation }>(
        `/schools/${encodeURIComponent(school.id)}${reservationsPath}/${encodeURIComponent(reservation.id)}/cancel`,
        { method: "POST" },
      );
      return response.data;
    },
    onSuccess: async () => {
      setCancelTarget(null);
      setCancelError("");
      setNotice(
        "Reservation cancelled. Any held copy is released to the next borrower in the queue.",
      );
      await invalidateReservations();
    },
    onError: (error) =>
      setCancelError(reservationError(error, "The reservation could not be cancelled.")),
  });

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilterError("");
    const borrowerId = borrowerIdInput.trim();
    const itemId = itemIdInput.trim();
    if (borrowerId && !uuidPattern.test(borrowerId)) {
      setFilterError("Enter a valid borrower profile UUID.");
      return;
    }
    if (itemId && !uuidPattern.test(itemId)) {
      setFilterError("Enter a valid catalog item UUID.");
      return;
    }
    setOffset(0);
    setFilters({
      ...(statusInput ? { status: statusInput } : {}),
      ...(itemId ? { itemId } : {}),
      ...(borrowerId && borrowerKind === "student" ? { studentId: borrowerId } : {}),
      ...(borrowerId && borrowerKind === "staff" ? { staffId: borrowerId } : {}),
    });
  }

  function clearFilters() {
    setStatusInput("");
    setBorrowerIdInput("");
    setItemIdInput("");
    setFilterError("");
    setOffset(0);
    setFilters({});
  }

  return (
    <Card className="shadow-none">
      <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle className="text-base">Reservations</CardTitle>
          <p className="text-sm text-muted-foreground">
            Holds placed on books for Student and Staff borrowers. Queues are first come, first
            served for each book; a returned copy is held for the next borrower in line.
          </p>
        </div>
        {canManageReservations && (
          <Button
            className="w-full shrink-0 sm:w-auto"
            onClick={() => {
              setNotice("");
              setCreateOpen(true);
            }}
            size="sm"
          >
            <Plus aria-hidden="true" />
            Reserve a book
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {notice && (
          <p
            className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm"
            role="status"
          >
            {notice}
          </p>
        )}
        {!canReadReservations ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            Viewing reservations requires the reservation reading permission. You can still place
            reservations for borrowers.
          </p>
        ) : (
          <>
            <form
              aria-label="Reservation filters"
              className="grid gap-3 rounded-lg border p-4 lg:grid-cols-[minmax(9rem,0.6fr)_minmax(8rem,0.5fr)_minmax(12rem,1fr)_minmax(12rem,1fr)_auto] lg:items-end"
              onSubmit={applyFilters}
            >
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">Status</span>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setStatusInput(event.target.value as "" | ReservationStatus)}
                  value={statusInput}
                >
                  <option value="">All statuses</option>
                  {(Object.keys(statusLabels) as ReservationStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {statusLabels[status]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">Borrower type</span>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setBorrowerKind(event.target.value as "student" | "staff")}
                  value={borrowerKind}
                >
                  <option value="student">Student</option>
                  <option value="staff">Staff</option>
                </select>
              </label>
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Borrower profile ID
                </span>
                <input
                  autoComplete="off"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setBorrowerIdInput(event.target.value)}
                  placeholder="UUID"
                  value={borrowerIdInput}
                />
              </label>
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">Catalog item ID</span>
                <input
                  autoComplete="off"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setItemIdInput(event.target.value)}
                  placeholder="UUID"
                  value={itemIdInput}
                />
              </label>
              <div className="flex gap-2">
                <Button size="sm" type="submit">
                  Apply
                </Button>
                {hasFilters && (
                  <Button onClick={clearFilters} size="sm" type="button" variant="outline">
                    Clear
                  </Button>
                )}
              </div>
              {filterError && (
                <p className="text-sm text-destructive lg:col-span-5" role="alert">
                  {filterError}
                </p>
              )}
            </form>

            {reservationsQuery.isPending ? (
              <LoadingState className="min-h-32" message="Loading reservations..." />
            ) : reservationsQuery.isError ? (
              reservationsQuery.error instanceof ApiClientError &&
              reservationsQuery.error.status === 403 ? (
                <UnauthorizedState
                  description="The server denied access to Library reservations in the current school context."
                  title="Reservation access unavailable"
                />
              ) : (
                <ErrorState
                  message="Reservations could not be loaded."
                  onRetry={() => void reservationsQuery.refetch()}
                />
              )
            ) : reservations.length === 0 ? (
              <EmptyState
                className="min-h-32 justify-center"
                description={
                  hasFilters
                    ? "No reservations match these filters."
                    : "Reservations placed for borrowers will appear here."
                }
                title={hasFilters ? "No matching reservations" : "No reservations"}
              />
            ) : (
              <>
                <DashboardDataTable
                  caption="Library reservations"
                  className="max-h-[34rem]"
                  headers={[
                    "Book",
                    "Borrower",
                    "Status",
                    "Queue position",
                    "Reserved",
                    "Hold expires",
                    ...(canManageReservations ? ["Actions"] : []),
                  ]}
                >
                  {reservations.map((reservation) => (
                    <tr className="border-t align-top" key={reservation.id}>
                      <td className="min-w-48 px-4 py-3">
                        <LibraryBookReference
                          canReadCatalog={canReadCatalog}
                          itemId={reservation.itemId}
                        />
                      </td>
                      <td className="min-w-48 px-4 py-3">
                        <span className="block">{reservation.studentId ? "Student" : "Staff"}</span>
                        <span className="block break-all font-mono text-xs text-muted-foreground">
                          {reservation.studentId ?? reservation.staffId}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            reservation.effectiveStatus === "READY" ||
                            reservation.effectiveStatus === "QUEUED"
                              ? "default"
                              : "outline"
                          }
                        >
                          {reservation.expired
                            ? "Hold expired"
                            : statusLabels[reservation.effectiveStatus]}
                        </Badge>
                        {reservation.expired && (
                          <span className="mt-1 block max-w-48 text-xs text-muted-foreground">
                            Released on the next circulation action.
                          </span>
                        )}
                        {reservation.effectiveStatus === "READY" && reservation.copyId && (
                          <span className="mt-1 block break-all font-mono text-xs text-muted-foreground">
                            Held copy: {reservation.copyId}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {reservation.effectiveStatus === "QUEUED" ? (
                          <QueuePosition reservation={reservation} />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {formatDateTime(reservation.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {reservation.status === "READY"
                          ? formatDateTime(reservation.expiresAt)
                          : "—"}
                      </td>
                      {canManageReservations && (
                        <td className="px-4 py-3">
                          {isCancellable(reservation) && (
                            <Button
                              aria-label={`Cancel reservation ${reservation.id}`}
                              onClick={() => {
                                setNotice("");
                                setCancelError("");
                                setCancelTarget(reservation);
                              }}
                              size="sm"
                              variant="outline"
                            >
                              <XCircle aria-hidden="true" />
                              Cancel
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </DashboardDataTable>
                <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p aria-live="polite" className="text-sm text-muted-foreground">
                    Showing {offset + 1}-{Math.min(offset + reservations.length, total)} of {total}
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
                      disabled={offset + pageSize >= total}
                      onClick={() => setOffset((current) => current + pageSize)}
                      size="sm"
                      variant="outline"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </CardContent>

      {createOpen && canManageReservations && (
        <CreateReservationDialog
          canReadCatalog={canReadCatalog}
          onClose={() => setCreateOpen(false)}
        />
      )}

      {cancelTarget && canManageReservations && (
        <LibraryConfirmDialog
          confirmLabel="Cancel reservation"
          description={
            cancelTarget.status === "READY"
              ? "Cancel this ready reservation? The held copy is released and offered to the next borrower in the queue."
              : "Cancel this queued reservation? The borrower leaves the queue for this book."
          }
          error={cancelError}
          keepLabel="Keep reservation"
          onClose={() => setCancelTarget(null)}
          onConfirm={() => cancelMutation.mutate(cancelTarget)}
          pending={cancelMutation.isPending}
          pendingLabel="Cancelling..."
          title="Cancel reservation"
        />
      )}
    </Card>
  );
}

/**
 * 1-based position among the book's QUEUED reservations. The API lists reservations oldest first
 * (createdAt, then id), the same order the server uses to promote the queue. Rows for the same
 * book share one cached request.
 */
function QueuePosition({ reservation }: { reservation: LibraryReservation }) {
  const queueQuery = useSchoolList<LibraryReservation>(reservationsPath, {
    limit: queuePageSize,
    offset: 0,
    itemId: reservation.itemId,
    status: "QUEUED",
  });
  if (queueQuery.isPending) return <span className="text-muted-foreground">Loading...</span>;
  if (queueQuery.isError) return <span className="text-muted-foreground">Unavailable</span>;
  const queue = queueQuery.data?.data ?? [];
  const queueTotal = queueQuery.data?.meta.total ?? queue.length;
  const index = queue.findIndex((entry) => entry.id === reservation.id);
  if (index === -1) {
    return (
      <span className="text-muted-foreground">
        {queueTotal > queuePageSize ? `After position ${queuePageSize}` : "Not in queue"}
      </span>
    );
  }
  return (
    <span>
      {index + 1} of {queueTotal}
    </span>
  );
}

function CreateReservationDialog({
  canReadCatalog,
  onClose,
}: {
  canReadCatalog: boolean;
  onClose(): void;
}) {
  const { school } = useAuth();
  const invalidateReservations = useInvalidateReservations();
  const [borrowerKind, setBorrowerKind] = useState<"student" | "staff">("student");
  const [borrowerId, setBorrowerId] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [itemId, setItemId] = useState("");
  const [formError, setFormError] = useState("");
  const [created, setCreated] = useState<LibraryReservation | null>(null);
  const submissionLock = useRef(false);

  const titlesQuery = useSchoolList<CatalogTitle>(
    "/library/catalog/items",
    { limit: queuePageSize, offset: 0, search: itemSearch.trim() || undefined },
    { enabled: canReadCatalog },
  );
  const activeTitles = (titlesQuery.data?.data ?? []).filter((title) => !title.archivedAt);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!school?.id) throw new Error("Select a school before placing a reservation.");
      const response = await apiRequest<{ data: LibraryReservation }>(
        `/schools/${encodeURIComponent(school.id)}${reservationsPath}`,
        {
          method: "POST",
          body: {
            itemId: itemId.trim(),
            ...(borrowerKind === "student"
              ? { studentId: borrowerId.trim() }
              : { staffId: borrowerId.trim() }),
          },
        },
      );
      return response.data;
    },
    onSuccess: async (reservation) => {
      setCreated(reservation);
      setFormError("");
      await invalidateReservations();
    },
    onError: (error) =>
      setFormError(reservationError(error, "The reservation could not be created.")),
    onSettled: () => {
      submissionLock.current = false;
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!uuidPattern.test(borrowerId.trim())) {
      setFormError("Enter a valid Student or Staff profile UUID.");
      return;
    }
    if (!uuidPattern.test(itemId.trim())) {
      setFormError(
        canReadCatalog ? "Select a book to reserve." : "Enter a valid catalog item UUID.",
      );
      return;
    }
    if (submissionLock.current || createMutation.isPending) return;
    submissionLock.current = true;
    createMutation.mutate();
  }

  return (
    <Dialog onOpenChange={(open) => !open && !createMutation.isPending && onClose()} open>
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Reserve a book</DialogTitle>
          <DialogDescription>
            Place a hold for one Student or Staff borrower. If a copy is free it is held
            immediately; otherwise the borrower joins the queue for this book.
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="space-y-4 py-2">
            <p
              className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm"
              role="status"
            >
              {created.effectiveStatus === "READY"
                ? "Reservation placed. A copy is being held for this borrower."
                : "Reservation placed. The borrower has joined the queue for this book."}
            </p>
            <dl className="grid gap-3 sm:grid-cols-2">
              <ReceiptField label="Reservation ID" value={created.id} />
              <ReceiptField label="Status" value={statusLabels[created.effectiveStatus]} />
              <ReceiptField label="Catalog item ID" value={created.itemId} />
              <ReceiptField
                label={created.studentId ? "Student profile ID" : "Staff profile ID"}
                value={created.studentId ?? created.staffId ?? "Unavailable"}
              />
              {created.copyId && <ReceiptField label="Held copy" value={created.copyId} />}
              {created.expiresAt && (
                <ReceiptField label="Hold expires" value={formatDateTime(created.expiresAt)} />
              )}
            </dl>
            <DialogFooter>
              <Button onClick={onClose} type="button">
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form className="space-y-4 py-2" onSubmit={submit}>
            <div className="grid gap-3 sm:grid-cols-[minmax(10rem,0.55fr)_minmax(0,1fr)]">
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Borrower profile type
                </span>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setBorrowerKind(event.target.value as "student" | "staff")}
                  value={borrowerKind}
                >
                  <option value="student">Student</option>
                  <option value="staff">Staff</option>
                </select>
              </label>
              <label className="space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Borrower profile UUID
                </span>
                <input
                  autoComplete="off"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setBorrowerId(event.target.value)}
                  placeholder="UUID returned by the school's profile API"
                  required
                  value={borrowerId}
                />
              </label>
            </div>
            {canReadCatalog ? (
              <>
                <label className="block space-y-1.5 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">
                    Search catalog title
                  </span>
                  <input
                    className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    maxLength={120}
                    onChange={(event) => {
                      setItemSearch(event.target.value);
                      setItemId("");
                    }}
                    placeholder="Search titles"
                    type="search"
                    value={itemSearch}
                  />
                </label>
                {titlesQuery.isPending ? (
                  <LoadingState className="min-h-20" message="Loading titles..." />
                ) : titlesQuery.isError ? (
                  titlesQuery.error instanceof ApiClientError &&
                  titlesQuery.error.status === 403 ? (
                    <UnauthorizedState
                      description="The server denied access to catalog titles in the current school context."
                      title="Catalog access denied"
                    />
                  ) : (
                    <ErrorState
                      message="Titles could not be loaded."
                      onRetry={() => void titlesQuery.refetch()}
                    />
                  )
                ) : (
                  <label className="block space-y-1.5 text-sm">
                    <span className="text-xs font-medium text-muted-foreground">Book title</span>
                    <select
                      className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onChange={(event) => setItemId(event.target.value)}
                      value={itemId}
                    >
                      <option value="">Select a title</option>
                      {activeTitles.map((title) => (
                        <option key={title.id} value={title.id}>
                          {title.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {titlesQuery.data && titlesQuery.data.meta.total > queuePageSize && (
                  <p className="text-xs text-muted-foreground">
                    Showing the first {queuePageSize} matching titles. Refine the search to find
                    others.
                  </p>
                )}
              </>
            ) : (
              <label className="block space-y-1.5 text-sm">
                <span className="text-xs font-medium text-muted-foreground">Catalog item UUID</span>
                <input
                  autoComplete="off"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onChange={(event) => setItemId(event.target.value)}
                  placeholder="Catalog item UUID"
                  required
                  value={itemId}
                />
              </label>
            )}
            {formError && (
              <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                {formError}
              </p>
            )}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                disabled={createMutation.isPending}
                onClick={onClose}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button disabled={createMutation.isPending} type="submit">
                {createMutation.isPending ? "Reserving..." : "Place reservation"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReceiptField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-all font-mono text-xs">{value}</dd>
    </div>
  );
}
