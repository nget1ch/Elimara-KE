import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Receipt } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import { DashboardDataTable } from "@/components/dashboard/dashboard-primitives";
import {
  PlatformMutationError,
  PlatformQueryError,
} from "@/components/superadmin/platform-query-error";
import { formatMinorAmount } from "@/components/superadmin/platform-revenue-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/data-states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api/client";
import type { PlatformPage, PlatformPayment, PlatformSchool } from "@/lib/api/platform-types";

const pageSize = 25;
/** School picker page size; the schools endpoint allows up to 100 per request. */
const schoolPageSize = 25;
/** Waits for a pause in typing before searching, so each keystroke is not a request. */
const schoolSearchDelayMilliseconds = 300;
const inputClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

type PaymentInput = {
  schoolId: string;
  amountMinor: number;
  currency: string;
  receivedOn: string;
  reference: string;
};

function currencyDigits(currency: string): number | null {
  try {
    return (
      new Intl.NumberFormat("en-GB", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return null;
  }
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

/** Converts a typed amount to minor units exactly, without floating-point rounding. */
export function toMinorUnits(amount: string, currency: string): number | string {
  const digits = currencyDigits(currency);
  if (digits === null) return "Enter a valid 3-letter currency code.";
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
  const trimmed = amount.trim().replace(/,/g, "");
  if (!pattern.test(trimmed)) {
    return digits === 0
      ? "Enter a whole amount."
      : `Enter an amount with up to ${digits} decimal places.`;
  }
  const [whole = "0", fraction = ""] = trimmed.split(".");
  const minor = Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, "0") || "0");
  if (!Number.isSafeInteger(minor) || minor < 1 || minor > 2_000_000_000) {
    return "Enter an amount greater than zero and within the allowed limit.";
  }
  return minor;
}

/**
 * The platform payment ledger (TD-5): payments actually received from schools, recorded by an
 * Administrator. These records are the only source of platform revenue.
 */
export function PlatformPaymentsLedger({ canRecord }: { canRecord: boolean }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [offset, setOffset] = useState(0);
  const [includeVoided, setIncludeVoided] = useState(false);
  const [form, setForm] = useState({
    schoolId: "",
    amount: "",
    currency: "KES",
    receivedOn: todayUtc(),
    reference: "",
  });
  const [validation, setValidation] = useState("");
  const [pending, setPending] = useState<PaymentInput | null>(null);
  const [toVoid, setToVoid] = useState<PlatformPayment | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [notice, setNotice] = useState("");

  const payments = useQuery({
    queryKey: ["platform-payments", offset, includeVoided],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformPayment>>(
        `/platform/payments?limit=${pageSize}&offset=${offset}&includeVoided=${includeVoided}`,
        { signal },
      ),
    retry: false,
  });
  // School picker: server-side search and pagination over GET /platform/schools. Each search and
  // page has its own query key, so a slower, older response can never replace newer results.
  const [schoolSearchInput, setSchoolSearchInput] = useState("");
  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolOffset, setSchoolOffset] = useState(0);
  const [selectedSchool, setSelectedSchool] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    // Only a changed search returns to the first page. Without this check the debounce that
    // runs on mount (with an unchanged, empty search) reset paging if the user had already
    // pressed "Next schools" within the delay.
    const nextSearch = schoolSearchInput.trim();
    if (nextSearch === schoolSearch) return;
    const timer = setTimeout(() => {
      setSchoolSearch(nextSearch);
      setSchoolOffset(0);
    }, schoolSearchDelayMilliseconds);
    return () => clearTimeout(timer);
  }, [schoolSearchInput, schoolSearch]);
  const schoolQuery = new URLSearchParams({
    limit: String(schoolPageSize),
    offset: String(schoolOffset),
  });
  if (schoolSearch) schoolQuery.set("search", schoolSearch);
  const schools = useQuery({
    queryKey: ["platform-schools", "payment-ledger", schoolSearch, schoolOffset],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformSchool>>(`/platform/schools?${schoolQuery.toString()}`, {
        signal,
      }),
    enabled: canRecord,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const schoolTotal = schools.data?.meta.total ?? 0;
  const schoolResults = schools.data?.data ?? [];
  const schoolOptions =
    selectedSchool && !schoolResults.some((school) => school.id === selectedSchool.id)
      ? [selectedSchool, ...schoolResults]
      : schoolResults;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["platform-payments"] });
    await queryClient.invalidateQueries({ queryKey: ["platform-revenue"] });
  }

  const record = useMutation({
    mutationFn: (input: PaymentInput) =>
      apiRequest<{ data: PlatformPayment }>("/platform/payments", { method: "POST", body: input }),
    onSuccess: async (response) => {
      setPending(null);
      setForm((current) => ({ ...current, amount: "", reference: "" }));
      setNotice(
        `Recorded ${formatMinorAmount(response.data.amountMinor, response.data.currency)} from ${response.data.schoolName}.`,
      );
      await refresh();
    },
  });
  const voidPayment = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      apiRequest<{ data: PlatformPayment }>(
        `/platform/payments/${encodeURIComponent(paymentId)}/void`,
        { method: "POST", body: { reason } },
      ),
    onSuccess: async (response) => {
      setToVoid(null);
      setVoidReason("");
      setNotice(`Payment ${response.data.reference} was voided and no longer counts as revenue.`);
      await refresh();
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currency = form.currency.trim().toUpperCase();
    if (!form.schoolId) return setValidation("Choose the school that paid.");
    if (!/^[A-Z]{3}$/.test(currency)) return setValidation("Enter a 3-letter currency code.");
    const amountMinor = toMinorUnits(form.amount, currency);
    if (typeof amountMinor === "string") return setValidation(amountMinor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.receivedOn) || form.receivedOn > todayUtc()) {
      return setValidation("Enter the date the payment was received; it cannot be in the future.");
    }
    if (!form.reference.trim()) return setValidation("Enter the payment reference.");
    setValidation("");
    setNotice("");
    record.reset();
    setPending({
      schoolId: form.schoolId,
      amountMinor,
      currency,
      receivedOn: form.receivedOn,
      reference: form.reference.trim(),
    });
  }

  const total = payments.data?.meta.total ?? 0;
  const schoolName = (schoolId: string) =>
    selectedSchool?.id === schoolId ? selectedSchool.name : schoolId;

  return (
    <section aria-labelledby="platform-payments-heading">
      <Card className="shadow-none">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <Receipt aria-hidden="true" className="size-[18px]" />
            </span>
            <CardTitle
              aria-level={3}
              className="text-base"
              id="platform-payments-heading"
              role="heading"
            >
              Payments received
            </CardTitle>
            {!canRecord && <Badge variant="outline">Read only</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            Record each payment after it is actually received from a school. These records are the
            only source of platform revenue. Errors are corrected by voiding, never by deleting.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {notice && (
            <p
              className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"
              role="status"
            >
              {notice}
            </p>
          )}
          {canRecord && (
            <form className="space-y-3 rounded-lg border p-4" noValidate onSubmit={handleSubmit}>
              <h4 className="text-sm font-semibold">Record a payment</h4>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-5">
                  <label className="block space-y-1.5" htmlFor={`${id}-school-search`}>
                    <span className="text-xs font-medium">Find a school</span>
                    <input
                      className={inputClassName}
                      id={`${id}-school-search`}
                      maxLength={100}
                      onChange={(event) => setSchoolSearchInput(event.target.value)}
                      placeholder="Search by school name, email or phone"
                      type="search"
                      value={schoolSearchInput}
                    />
                  </label>
                  {schools.isError ? (
                    <PlatformQueryError
                      error={schools.error}
                      onRetry={() => void schools.refetch()}
                      resource="the school list"
                    />
                  ) : (
                    <>
                      <label className="block space-y-1.5" htmlFor={`${id}-school`}>
                        <span className="text-xs font-medium">Paying school</span>
                        <select
                          className={inputClassName}
                          disabled={schools.isPending}
                          id={`${id}-school`}
                          onChange={(event) => {
                            const chosen = schoolOptions.find(
                              (school) => school.id === event.target.value,
                            );
                            setSelectedSchool(chosen ? { id: chosen.id, name: chosen.name } : null);
                            setForm({ ...form, schoolId: chosen?.id ?? "" });
                          }}
                          value={form.schoolId}
                        >
                          <option value="">
                            {schools.isPending ? "Loading schools..." : "Choose"}
                          </option>
                          {schoolOptions.map((school) => (
                            <option key={school.id} value={school.id}>
                              {school.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!schools.isPending && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <p aria-live="polite">
                            {schools.isFetching
                              ? "Searching schools..."
                              : schoolTotal === 0
                                ? schoolSearch
                                  ? `No schools match “${schoolSearch}”.`
                                  : "No schools are available."
                                : `Schools ${schoolOffset + 1}–${Math.min(schoolOffset + schoolPageSize, schoolTotal)} of ${schoolTotal}`}
                          </p>
                          {schoolTotal > schoolPageSize && (
                            <div className="flex gap-2">
                              <Button
                                disabled={schoolOffset === 0 || schools.isFetching}
                                onClick={() =>
                                  setSchoolOffset((current) =>
                                    Math.max(0, current - schoolPageSize),
                                  )
                                }
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                Previous schools
                              </Button>
                              <Button
                                disabled={
                                  schoolOffset + schoolPageSize >= schoolTotal || schools.isFetching
                                }
                                onClick={() =>
                                  setSchoolOffset((current) => current + schoolPageSize)
                                }
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                Next schools
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
                <label className="block space-y-1.5" htmlFor={`${id}-amount`}>
                  <span className="text-xs font-medium">Amount received</span>
                  <input
                    className={inputClassName}
                    id={`${id}-amount`}
                    inputMode="decimal"
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    value={form.amount}
                  />
                </label>
                <label className="block space-y-1.5" htmlFor={`${id}-currency`}>
                  <span className="text-xs font-medium">Currency</span>
                  <input
                    className={inputClassName}
                    id={`${id}-currency`}
                    maxLength={3}
                    onChange={(event) => setForm({ ...form, currency: event.target.value })}
                    value={form.currency}
                  />
                </label>
                <label className="block space-y-1.5" htmlFor={`${id}-date`}>
                  <span className="text-xs font-medium">Date received</span>
                  <input
                    className={inputClassName}
                    id={`${id}-date`}
                    max={todayUtc()}
                    onChange={(event) => setForm({ ...form, receivedOn: event.target.value })}
                    type="date"
                    value={form.receivedOn}
                  />
                </label>
                <label className="block space-y-1.5 lg:col-span-5" htmlFor={`${id}-reference`}>
                  <span className="text-xs font-medium">Reference</span>
                  <input
                    className={inputClassName}
                    id={`${id}-reference`}
                    maxLength={120}
                    onChange={(event) => setForm({ ...form, reference: event.target.value })}
                    placeholder="Bank or mobile-money transaction reference"
                    value={form.reference}
                  />
                </label>
              </div>
              {validation && (
                <p className="text-sm text-destructive" role="alert">
                  {validation}
                </p>
              )}
              <Button type="submit">Review payment</Button>
            </form>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input
              checked={includeVoided}
              onChange={(event) => {
                setIncludeVoided(event.target.checked);
                setOffset(0);
              }}
              type="checkbox"
            />
            Show voided payments
          </label>

          {payments.isPending ? (
            <LoadingState message="Loading recorded payments..." />
          ) : payments.isError ? (
            <PlatformQueryError
              error={payments.error}
              onRetry={() => void payments.refetch()}
              resource="recorded payments"
            />
          ) : payments.data.data.length === 0 ? (
            <EmptyState
              description="No payments have been recorded yet."
              title="No payments recorded"
            />
          ) : (
            <DashboardDataTable
              caption="Recorded platform payments"
              headers={[
                "Received",
                "School",
                "Amount",
                "Reference",
                "Status",
                ...(canRecord ? ["Actions"] : []),
              ]}
            >
              {payments.data.data.map((payment) => (
                <tr className="border-t align-top" key={payment.id}>
                  <td className="whitespace-nowrap px-4 py-3">{payment.receivedOn}</td>
                  <th className="px-4 py-3 text-left font-medium" scope="row">
                    {payment.schoolName}
                  </th>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    {formatMinorAmount(payment.amountMinor, payment.currency)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{payment.reference}</td>
                  <td className="px-4 py-3">
                    <Badge variant={payment.voidedAt ? "outline" : "secondary"}>
                      {payment.voidedAt ? "Voided" : "Recorded"}
                    </Badge>
                    {payment.voidReason && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {payment.voidReason}
                      </span>
                    )}
                  </td>
                  {canRecord && (
                    <td className="px-4 py-3">
                      {!payment.voidedAt && (
                        <Button
                          aria-label={`Void payment ${payment.reference}`}
                          onClick={() => {
                            voidPayment.reset();
                            setVoidReason("");
                            setToVoid(payment);
                          }}
                          size="sm"
                          variant="outline"
                        >
                          Void
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </DashboardDataTable>
          )}
          {!payments.isPending && !payments.isError && total > pageSize && (
            <div className="flex items-center justify-between border-t pt-4 text-xs text-muted-foreground">
              <p>{`Showing ${offset + 1}–${Math.min(offset + pageSize, total)} of ${total} payments`}</p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0 || payments.isFetching}
                  onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offset + pageSize >= total || payments.isFetching}
                  onClick={() => setOffset((current) => current + pageSize)}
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
          if (!open && !record.isPending) setPending(null);
        }}
        open={pending !== null}
      >
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record this payment?</DialogTitle>
            <DialogDescription>
              Only record money that has actually been received. The record is audited and counts as
              revenue until it is voided.
            </DialogDescription>
          </DialogHeader>
          {pending && (
            <dl className="divide-y rounded-md border text-sm">
              {[
                ["School", schoolName(pending.schoolId)],
                ["Amount", formatMinorAmount(pending.amountMinor, pending.currency)],
                ["Received", pending.receivedOn],
                ["Reference", pending.reference],
              ].map(([label, value]) => (
                <div className="grid grid-cols-[110px_1fr] gap-2 px-3 py-2" key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-all">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <PlatformMutationError error={record.error} />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              disabled={record.isPending}
              onClick={() => setPending(null)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={record.isPending}
              onClick={() => {
                if (pending) record.mutate(pending);
              }}
              type="button"
            >
              {record.isPending ? "Recording..." : "Record payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        onOpenChange={(open) => {
          if (!open && !voidPayment.isPending) setToVoid(null);
        }}
        open={toVoid !== null}
      >
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Void payment {toVoid?.reference}?</DialogTitle>
            <DialogDescription>
              A voided payment stays on record but no longer counts as revenue. This cannot be
              undone; record the payment again if it was voided by mistake.
            </DialogDescription>
          </DialogHeader>
          <label className="block space-y-1.5" htmlFor={`${id}-void-reason`}>
            <span className="text-sm font-medium">Reason</span>
            <textarea
              className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              id={`${id}-void-reason`}
              maxLength={500}
              onChange={(event) => setVoidReason(event.target.value)}
              value={voidReason}
            />
          </label>
          <PlatformMutationError error={voidPayment.error} />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              disabled={voidPayment.isPending}
              onClick={() => setToVoid(null)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              className="bg-destructive text-white"
              disabled={voidPayment.isPending || !voidReason.trim()}
              onClick={() => {
                if (toVoid) {
                  voidPayment.mutate({ paymentId: toVoid.id, reason: voidReason.trim() });
                }
              }}
              type="button"
            >
              {voidPayment.isPending ? "Voiding..." : "Void payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
