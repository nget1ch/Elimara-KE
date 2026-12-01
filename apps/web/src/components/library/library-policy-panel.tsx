import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Settings2 } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState, UnauthorizedState } from "@/components/ui/data-states";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { useSchoolData } from "@/lib/api/school-data";

/** The school-wide circulation policy, exactly as `GET`/`PUT /library/policy` return it. */
export type LibraryPolicy = {
  loanPeriodDays: number;
  maxActiveLoans: number;
  maxRenewals: number;
  reservationHoldDays: number;
  updatedAt: string;
};

type PolicyField = "loanPeriodDays" | "maxActiveLoans" | "maxRenewals" | "reservationHoldDays";
type PolicyValues = Record<PolicyField, number>;
type PolicyDraft = Record<PolicyField, string>;
type FieldErrors = Partial<Record<PolicyField, string>>;

const policyPath = "/library/policy";
/** Upper bound enforced by the API for every policy field (PostgreSQL integer). */
const maxPolicyValue = 2_147_483_647;

/** Field order, labels and minimums mirror the API's `PUT /policy` body schema. */
const policyFields: ReadonlyArray<{
  key: PolicyField;
  label: string;
  unit: string;
  min: number;
  help: string;
}> = [
  {
    key: "loanPeriodDays",
    label: "Loan period",
    unit: "days",
    min: 1,
    help: "Days until an issued book is due. Each renewal extends the due date by this period.",
  },
  {
    key: "maxActiveLoans",
    label: "Maximum active loans",
    unit: "books",
    min: 1,
    help: "Books a single borrower may hold on loan at the same time.",
  },
  {
    key: "maxRenewals",
    label: "Maximum renewals",
    unit: "renewals",
    min: 0,
    help: "Times one loan may be renewed. Use 0 to disallow renewals.",
  },
  {
    key: "reservationHoldDays",
    label: "Reservation hold",
    unit: "days",
    min: 1,
    help: "Days a returned copy is held for the next reserving borrower before the hold expires.",
  },
];

const emptyDraft: PolicyDraft = {
  loanPeriodDays: "",
  maxActiveLoans: "",
  maxRenewals: "",
  reservationHoldDays: "",
};

function toDraft(policy: LibraryPolicy): PolicyDraft {
  return {
    loanPeriodDays: String(policy.loanPeriodDays),
    maxActiveLoans: String(policy.maxActiveLoans),
    maxRenewals: String(policy.maxRenewals),
    reservationHoldDays: String(policy.reservationHoldDays),
  };
}

function validateDraft(draft: PolicyDraft): { values?: PolicyValues; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const values = {} as PolicyValues;
  for (const field of policyFields) {
    const raw = draft[field.key].trim();
    if (!/^\d+$/.test(raw)) {
      errors[field.key] = `Enter a whole number of ${field.unit}.`;
      continue;
    }
    const value = Number(raw);
    if (value < field.min) {
      errors[field.key] = `Must be at least ${field.min}.`;
    } else if (value > maxPolicyValue) {
      errors[field.key] = `Must be ${maxPolicyValue.toLocaleString("en-GB")} or less.`;
    } else {
      values[field.key] = value;
    }
  }
  return Object.keys(errors).length ? { errors } : { values, errors };
}

function isPolicyField(path: string | undefined): path is PolicyField {
  return policyFields.some((field) => field.key === path);
}

function saveErrorMessage(error: unknown) {
  if (!(error instanceof ApiClientError)) {
    return error instanceof Error ? error.message : "The policy could not be saved.";
  }
  if (error.status === 403) return "The server denied saving the circulation policy.";
  switch (error.code) {
    case "VALIDATION_FAILED":
      return "The server rejected one or more values. Check the highlighted fields.";
    case "INVALID_POLICY_VALUE":
      return "A day duration is too large to produce a valid date. Enter a smaller number of days.";
    default:
      return error.message || "The policy could not be saved.";
  }
}

function formatUpdatedAt(value: string) {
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

/**
 * School-wide Library circulation policy. Render only when the server-provided permissions
 * include `library.policy.manage`; both policy endpoints require that permission.
 */
export function LibraryPolicyPanel() {
  const { school } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PolicyDraft>(emptyDraft);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const submissionLock = useRef(false);
  const policyQuery = useSchoolData<{ data: LibraryPolicy | null }>(policyPath, {});
  const policy = policyQuery.data?.data ?? null;

  const saveMutation = useMutation({
    mutationFn: async (values: PolicyValues) => {
      if (!school?.id) throw new Error("Select a school before saving the policy.");
      const response = await apiRequest<{ data: LibraryPolicy }>(
        `/schools/${encodeURIComponent(school.id)}${policyPath}`,
        { method: "PUT", body: values },
      );
      return response.data;
    },
    onSuccess: async () => {
      setSaveError("");
      setFieldErrors({});
      setEditing(false);
      setNotice("Circulation policy saved. It applies to future issues, renewals, and holds.");
      if (school?.id) {
        await queryClient.invalidateQueries({ queryKey: ["school-data", school.id, policyPath] });
      }
    },
    onError: (error) => {
      setSaveError(saveErrorMessage(error));
      if (error instanceof ApiClientError && error.code === "VALIDATION_FAILED") {
        const serverErrors: FieldErrors = {};
        for (const issue of error.issues) {
          if (isPolicyField(issue.path)) {
            serverErrors[issue.path] = issue.message || "Rejected by the server.";
          }
        }
        setFieldErrors(serverErrors);
      }
    },
    onSettled: () => {
      submissionLock.current = false;
    },
  });

  function startEditing() {
    setNotice("");
    setSaveError("");
    setFieldErrors({});
    setDraft(policy ? toDraft(policy) : emptyDraft);
    setEditing(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError("");
    const { values, errors } = validateDraft(draft);
    setFieldErrors(errors);
    if (!values) return;
    if (submissionLock.current || saveMutation.isPending) return;
    submissionLock.current = true;
    saveMutation.mutate(values);
  }

  return (
    <Card className="shadow-none">
      <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings2 aria-hidden="true" className="size-4 text-muted-foreground" />
            Circulation policy
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            School-wide rules for issuing, renewing, and reserving books. Changes apply to future
            issues, renewals, and holds; existing due dates are not changed.
          </p>
        </div>
        {!editing && policyQuery.isSuccess && (
          <Button className="w-full shrink-0 sm:w-auto" onClick={startEditing} size="sm">
            <Pencil aria-hidden="true" />
            {policy ? "Edit policy" : "Configure policy"}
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

        {policyQuery.isPending ? (
          <LoadingState className="min-h-24" message="Loading circulation policy..." />
        ) : policyQuery.isError ? (
          policyQuery.error instanceof ApiClientError && policyQuery.error.status === 403 ? (
            <UnauthorizedState
              description="The server denied access to the circulation policy in the current school context."
              title="Policy access unavailable"
            />
          ) : (
            <ErrorState
              message="The circulation policy could not be loaded."
              onRetry={() => void policyQuery.refetch()}
            />
          )
        ) : editing ? (
          <form aria-label="Circulation policy" className="space-y-4" noValidate onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              {policyFields.map((field) => {
                const error = fieldErrors[field.key];
                const inputId = `library-policy-${field.key}`;
                const errorId = `${inputId}-error`;
                const helpId = `${inputId}-help`;
                return (
                  <div className="space-y-1.5 text-sm" key={field.key}>
                    <label
                      className="block text-xs font-medium text-muted-foreground"
                      htmlFor={inputId}
                    >
                      {field.label} ({field.unit})
                    </label>
                    <input
                      aria-describedby={error ? `${helpId} ${errorId}` : helpId}
                      aria-invalid={error ? true : undefined}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive"
                      disabled={saveMutation.isPending}
                      id={inputId}
                      inputMode="numeric"
                      min={field.min}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                      }
                      step={1}
                      type="number"
                      value={draft[field.key]}
                    />
                    <p className="text-xs text-muted-foreground" id={helpId}>
                      {field.help}
                    </p>
                    {error && (
                      <p className="text-xs text-destructive" id={errorId}>
                        {error}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {saveError && (
              <p
                className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {saveError} You can correct the values and save again.
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                disabled={saveMutation.isPending}
                onClick={() => {
                  setEditing(false);
                  setSaveError("");
                  setFieldErrors({});
                }}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button disabled={saveMutation.isPending} type="submit">
                {saveMutation.isPending ? "Saving policy..." : "Save policy"}
              </Button>
            </div>
          </form>
        ) : policy ? (
          <>
            <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {policyFields.map((field) => (
                <div className="rounded-lg border p-3" key={field.key}>
                  <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
                  <dd className="mt-1 text-lg font-semibold">
                    {policy[field.key]}{" "}
                    <span className="text-sm font-normal text-muted-foreground">{field.unit}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              Last updated {formatUpdatedAt(policy.updatedAt)}
            </p>
          </>
        ) : (
          <div className="space-y-2 rounded-lg border border-dashed p-4">
            <Badge variant="outline">Not configured</Badge>
            <p className="text-sm text-muted-foreground">
              No circulation policy is set for this school. Issuing books, renewals, and
              reservations are refused by the server until a policy is configured.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
