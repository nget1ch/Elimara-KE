import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { PlatformMutationError, PlatformQueryError } from "@/components/superadmin/platform-query-error";
import {
  PlatformSchoolRegistrationFields,
  readSchoolRegistrationForm,
  toSchoolRegistrationDraft,
  validateSchoolRegistrationForm,
} from "@/components/superadmin/platform-school-registration-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type {
  PlatformPage,
  PlatformSchool,
  PlatformSchoolRegistration,
  PlatformSchoolRegistrationChecklistItem,
  PlatformSubscription,
  SchoolRegistrationChecklistOutcome,
  SchoolRegistrationWorkflowStatus,
} from "@/lib/api/platform-types";

type Props = {
  school: PlatformSchool;
  canManage: boolean;
};

type RegistrationResponse = { data: PlatformSchoolRegistration };
type ReviewAction = "START_REVIEW" | "REQUEST_CHANGES" | "APPROVE" | "REJECT";

function formatDate(value: string | null | undefined) {
  if (!value) return "Not provided";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[190px_1fr] sm:gap-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-all text-sm">{value || "Not provided"}</dd>
    </div>
  );
}

function outcomeLabel(outcome: string) {
  return outcome.replaceAll("_", " ");
}

function isEditableStatus(status: SchoolRegistrationWorkflowStatus) {
  return status === "DRAFT" || status === "CHANGES_REQUESTED";
}

function isCompletedChecklistOutcome(outcome: SchoolRegistrationChecklistOutcome) {
  return outcome !== "PENDING";
}

export function PlatformSchoolRegistrationPanel({ school, canManage }: Props) {
  const queryClient = useQueryClient();
  const schoolId = school.id;
  const registrationQueryKey = ["platform-school-registration", schoolId];
  const registration = useQuery({
    queryKey: registrationQueryKey,
    queryFn: ({ signal }) =>
      apiRequest<RegistrationResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/registration`,
        { signal },
      ),
    retry: false,
  });
  const subscriptions = useQuery({
    queryKey: ["platform-school-subscriptions", schoolId],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformSubscription>>(
        `/platform/schools/${encodeURIComponent(schoolId)}/subscriptions?limit=100&offset=0`,
        { signal },
      ),
    retry: false,
  });
  const [formValidationError, setFormValidationError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitConfirmation, setSubmitConfirmation] = useState<ReturnType<
    typeof toSchoolRegistrationDraft
  > | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const currentRegistration = registration.data?.data.registration;

  function applyRegistrationResponse(response: RegistrationResponse) {
    queryClient.setQueryData(registrationQueryKey, response);
    queryClient.setQueryData(["platform-school-details", schoolId], {
      data: response.data.school,
    });
  }

  const saveDraft = useMutation({
    mutationFn: (input: ReturnType<typeof toSchoolRegistrationDraft>) =>
      apiRequest<RegistrationResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/registration`,
        { method: "PATCH", body: input },
      ),
    onSuccess: (response) => {
      applyRegistrationResponse(response);
      setNotice("Registration draft saved.");
      setFormValidationError("");
    },
  });
  const submitRegistration = useMutation({
    mutationFn: () =>
      apiRequest<RegistrationResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/registration/submit`,
        { method: "POST" },
      ),
    onSuccess: (response) => {
      applyRegistrationResponse(response);
      setNotice("Registration submitted for Elimara review. The school remains suspended.");
      setSubmitConfirmation(null);
    },
  });
  const review = useMutation({
    mutationFn: (input: { action: ReviewAction; comments?: string; reason?: string }) =>
      apiRequest<RegistrationResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/registration/review`,
        { method: "POST", body: input },
      ),
    onSuccess: (response) => {
      applyRegistrationResponse(response);
      setNotice(`Registration workflow updated to ${response.data.registration.workflowStatus}.`);
    },
  });
  const updateChecklist = useMutation({
    mutationFn: ({
      itemKey,
      input,
    }: {
      itemKey: string;
      input: {
        outcome: SchoolRegistrationChecklistOutcome;
        comments?: string;
        reason?: string;
      };
    }) =>
      apiRequest<RegistrationResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/registration/checklist/${encodeURIComponent(itemKey)}`,
        { method: "PUT", body: input },
      ),
    onSuccess: (response) => {
      applyRegistrationResponse(response);
      setNotice("Checklist outcome saved.");
    },
  });
  const updateVerification = useMutation({
    mutationFn: (input: { outcome: "VERIFIED" | "DISCREPANCY"; comments?: string | null }) =>
      apiRequest<RegistrationResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/registration/regulatory-verification`,
        { method: "PUT", body: input },
      ),
    onSuccess: (response) => {
      applyRegistrationResponse(response);
      setNotice("Elimara's internal regulatory-information verification was saved.");
    },
  });

  function handleSaveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readSchoolRegistrationForm(event.currentTarget);
    const problem = validateSchoolRegistrationForm(values, { requirePlan: false });
    if (problem) {
      setFormValidationError(problem);
      return;
    }
    setNotice("");
    saveDraft.mutate(toSchoolRegistrationDraft(values));
  }

  function prepareSubmission() {
    const form = formRef.current;
    if (!form) return;
    const values = readSchoolRegistrationForm(form);
    const problem = validateSchoolRegistrationForm(values, {
      requirePlan: false,
      requireSubmissionFields: true,
    });
    if (problem) {
      setFormValidationError(problem);
      setSubmitConfirmation(null);
      return;
    }
    setFormValidationError("");
    setSubmitConfirmation(toSchoolRegistrationDraft(values));
  }

  async function confirmSubmission() {
    if (!submitConfirmation) return;
    setNotice("");
    try {
      await saveDraft.mutateAsync(submitConfirmation);
      await submitRegistration.mutateAsync();
    } catch {
      return;
    }
  }

  if (registration.isPending) {
    return <p className="text-sm text-muted-foreground">Loading school registration...</p>;
  }
  // Schools created before the registration foundation have no profile; the API answers with
  // this specific 404, which is an empty state rather than a failure. Every other error stays
  // visible with its retry.
  const registrationMissing =
    registration.error instanceof ApiClientError &&
    registration.error.status === 404 &&
    registration.error.code === "SCHOOL_REGISTRATION_NOT_FOUND";
  if (registration.isError && !registrationMissing) {
    return (
      <PlatformQueryError
        error={registration.error}
        onRetry={() => void registration.refetch()}
        resource="this school's registration"
      />
    );
  }
  if (!currentRegistration) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        No registration profile was returned for this school.
      </p>
    );
  }

  const profile = currentRegistration;
  const regulatory = profile.regulatoryRecord;
  const editable = canManage && isEditableStatus(profile.workflowStatus);
  const activeSubscription =
    subscriptions.data?.data.find((item) => item.endedAt === null) ?? null;
  const activeChecklist = profile.checklist.filter(
    (item) => item.ownershipApplies === null || item.ownershipApplies === profile.ownership,
  );
  const completedChecklist = activeChecklist.filter((item) =>
    isCompletedChecklistOutcome(item.outcome),
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Elimara workflow</span>
        <Badge variant={profile.workflowStatus === "APPROVED" ? "secondary" : "outline"}>
          {profile.workflowStatus}
        </Badge>
        <span className="ml-2 text-sm font-medium">Regulatory status</span>
        <Badge variant="outline">{regulatory?.status ?? "NOT PROVIDED"}</Badge>
        <span className="ml-2 text-sm font-medium">Operational status</span>
        <Badge variant={school.status === "ACTIVE" ? "secondary" : "outline"}>{school.status}</Badge>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">
        These statuses are independent. Elimara review does not grant statutory registration or
        change the school's operational status.
      </p>

      {notice && (
        <p
          className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"
          role="status"
        >
          {notice}
        </p>
      )}

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">
            {editable ? "Registration profile" : "School registration profile"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {editable ? (
            <form
              key={profile.updatedAt}
              className="space-y-4"
              noValidate
              onSubmit={(event) => void handleSaveDraft(event)}
              ref={formRef}
            >
              <PlatformSchoolRegistrationFields
                mode="edit"
                registration={profile}
                school={school}
              />
              {formValidationError && (
                <p className="text-sm text-destructive" role="alert">
                  {formValidationError}
                </p>
              )}
              <PlatformMutationError error={saveDraft.error} />
              <PlatformMutationError error={submitRegistration.error} />
              <div className="flex flex-wrap gap-2">
                <Button disabled={saveDraft.isPending || submitRegistration.isPending} type="submit">
                  {saveDraft.isPending ? "Saving draft..." : "Save draft"}
                </Button>
                <Button
                  disabled={saveDraft.isPending || submitRegistration.isPending}
                  onClick={prepareSubmission}
                  type="button"
                  variant="outline"
                >
                  Validate and submit
                </Button>
              </div>
              {submitConfirmation && (
                <div className="space-y-3 rounded-md border border-primary/30 bg-muted/30 p-4">
                  <p className="text-sm">
                    Submit this completed registration for Elimara review? The school will remain{" "}
                    <strong>{school.status}</strong>; submission does not activate it or grant
                    statutory registration.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={saveDraft.isPending || submitRegistration.isPending}
                      onClick={() => void confirmSubmission()}
                      type="button"
                    >
                      {submitRegistration.isPending ? "Submitting..." : "Confirm submission"}
                    </Button>
                    <Button
                      onClick={() => setSubmitConfirmation(null)}
                      type="button"
                      variant="outline"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </form>
          ) : (
            <RegistrationSummary school={school} registration={profile} />
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Platform subscription</CardTitle>
        </CardHeader>
        <CardContent>
          {subscriptions.isPending ? (
            <p className="text-sm text-muted-foreground">Loading subscription information...</p>
          ) : subscriptions.isError ? (
            <PlatformQueryError
              error={subscriptions.error}
              onRetry={() => void subscriptions.refetch()}
              resource="this school's subscription information"
            />
          ) : activeSubscription ? (
            <dl className="divide-y rounded-lg border">
              <Detail label="Current plan" value={`${activeSubscription.planName} (${activeSubscription.planCode})`} />
              <Detail label="Assigned" value={formatDate(activeSubscription.assignedAt)} />
              <Detail
                label="Plan entitlements"
                value={Object.entries(activeSubscription.entitlements)
                  .map(([key, value]) => `${key}: ${String(value)}`)
                  .join(", ")}
              />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No current subscription assignment was returned.</p>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Review checklist</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {completedChecklist} of {activeChecklist.length} applicable checklist items have an
            outcome.
          </p>
          {activeChecklist.length === 0 ? (
            <p className="text-sm text-muted-foreground">No checklist items were returned.</p>
          ) : (
            <ul className="space-y-3">
              {activeChecklist.map((item) => (
                <ChecklistItem
                  canManage={canManage && profile.workflowStatus === "UNDER_REVIEW"}
                  item={item}
                  key={item.id}
                  onSave={(input) => updateChecklist.mutateAsync({ itemKey: item.key, input })}
                  saving={updateChecklist.isPending}
                  saveError={updateChecklist.error}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Elimara internal regulatory verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            This records Elimara's review of the submitted regulatory information; it is not a
            regulatory registration or government approval.
          </p>
          <dl className="divide-y rounded-lg border">
            <Detail label="Internal verification outcome" value={outcomeLabel(regulatory?.verificationOutcome ?? "NOT_REVIEWED")} />
            <Detail label="Reviewed by" value={regulatory?.verificationReviewerUserId} />
            <Detail label="Reviewed at" value={formatDate(regulatory?.verificationReviewedAt)} />
            <Detail label="Verification comments" value={regulatory?.verificationComments} />
          </dl>
          {canManage && profile.workflowStatus === "UNDER_REVIEW" && (
            <RegulatoryVerificationForm
              error={updateVerification.error}
              isPending={updateVerification.isPending}
              initialOutcome={regulatory?.verificationOutcome ?? "NOT_REVIEWED"}
              initialComments={regulatory?.verificationComments ?? ""}
              onSave={(input) => updateVerification.mutateAsync(input)}
            />
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Review decisions</CardTitle>
        </CardHeader>
        <CardContent>
          {profile.decisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No review decisions have been recorded.</p>
          ) : (
            <ol className="space-y-3">
              {profile.decisions.map((decision) => (
                <li className="rounded-md border p-3" key={decision.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{decision.toStatus}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(decision.occurredAt)} · Reviewer {decision.actorUserId}
                    </span>
                  </div>
                  {decision.reason && <p className="mt-2 text-sm">Reason: {decision.reason}</p>}
                  {decision.comments && <p className="mt-1 text-sm">Comments: {decision.comments}</p>}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {canManage && (
        <ReviewActions
          error={review.error}
          isPending={review.isPending}
          onReview={(input) => review.mutateAsync(input)}
          status={profile.workflowStatus}
        />
      )}
    </div>
  );
}

function RegistrationSummary({
  school,
  registration,
}: {
  school: PlatformSchool;
  registration: PlatformSchoolRegistration["registration"];
}) {
  const regulatory = registration.regulatoryRecord;
  return (
    <div className="space-y-4">
      <dl className="divide-y rounded-lg border">
        <Detail label="Official school name" value={school.name} />
        <Detail label="Ownership" value={registration.ownership} />
        <Detail label="School type" value={registration.schoolType} />
        <Detail label="County" value={registration.county} />
        <Detail label="Sub-county" value={registration.subCounty} />
        <Detail label="Physical location" value={registration.physicalLocation} />
        <Detail label="School phone" value={school.contactPhone} />
        <Detail label="School email" value={school.contactEmail} />
        <Detail label="Owner, proprietor, or sponsoring body" value={registration.ownerOrSponsor} />
        <Detail label="Headteacher" value={registration.headteacherFullName} />
        <Detail label="Headteacher's phone" value={registration.headteacherPhone} />
        <Detail label="Headteacher's email" value={registration.headteacherEmail} />
        <Detail label="Education level" value="Primary" />
        <Detail label="Curriculum" value={registration.curriculum} />
        <Detail
          label="Approximate learners / teachers / other staff"
          value={[
            registration.approximateLearnerCount,
            registration.approximateTeacherCount,
            registration.approximateNonTeachingCount,
          ]
            .map((count) => count ?? "Not provided")
            .join(" / ")}
        />
        <Detail label="Primary contact person" value={registration.primaryContactPerson} />
        <Detail label="Primary contact phone" value={registration.primaryContactPhone} />
        <Detail label="Registration date" value={formatDate(registration.createdAt)} />
      </dl>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Regulatory information</h3>
        <dl className="divide-y rounded-lg border">
          <Detail label="Regulatory status" value={regulatory?.status} />
          <Detail label="Ministry registration number" value={regulatory?.registrationNumber} />
          <Detail label="Issuing authority" value={regulatory?.issuingAuthority} />
          <Detail label="Certificate type/details" value={regulatory?.certificateType} />
          <Detail label="Certificate issue date" value={formatDate(regulatory?.certificateIssueDate)} />
          <Detail label="Certificate expiry date" value={formatDate(regulatory?.certificateExpiryDate)} />
        </dl>
      </div>
    </div>
  );
}

function ChecklistItem({
  canManage,
  item,
  onSave,
  saving,
  saveError,
}: {
  canManage: boolean;
  item: PlatformSchoolRegistrationChecklistItem;
  onSave(input: {
    outcome: SchoolRegistrationChecklistOutcome;
    comments?: string;
    reason?: string;
  }): Promise<unknown>;
  saving: boolean;
  saveError: Error | null;
}) {
  const [outcome, setOutcome] = useState(item.outcome);
  const [comments, setComments] = useState(item.comments ?? "");
  const [reason, setReason] = useState(item.reason ?? "");

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await onSave({
        outcome,
        ...(comments.trim() ? { comments: comments.trim() } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
    } catch {
      return;
    }
  }

  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{item.title}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {item.required ? "Required" : "Optional"} · Outcome: {outcomeLabel(item.outcome)}
            {item.sourceReference ? ` · Source: ${item.sourceReference}` : ""}
          </p>
        </div>
        {item.reviewedAt && (
          <span className="text-xs text-muted-foreground">
            Reviewed {formatDate(item.reviewedAt)}
          </span>
        )}
      </div>
      {canManage && (
        <form className="mt-3 space-y-3" onSubmit={(event) => void handleSave(event)}>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium">Checklist outcome</span>
            <select
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              onChange={(event) => {
                const next =
                  ([
                    "PENDING",
                    "VERIFIED",
                    "NOT_VERIFIED",
                    "NOT_APPLICABLE",
                  ] as const).find((candidate) => candidate === event.target.value) ?? "PENDING";
                setOutcome(next);
              }}
              value={outcome}
            >
              <option value="PENDING">Pending</option>
              <option value="VERIFIED">Verified</option>
              <option value="NOT_VERIFIED">Not verified</option>
              <option value="NOT_APPLICABLE">Not applicable</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium">Checklist comments (optional)</span>
            <textarea
              className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              maxLength={4000}
              onChange={(event) => setComments(event.target.value)}
              value={comments}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium">Checklist reason (optional)</span>
            <textarea
              className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              maxLength={4000}
              onChange={(event) => setReason(event.target.value)}
              value={reason}
            />
          </label>
          <PlatformMutationError error={saveError} />
          <Button disabled={saving} size="sm" type="submit">
            {saving ? "Saving outcome..." : "Save checklist outcome"}
          </Button>
        </form>
      )}
    </li>
  );
}

function RegulatoryVerificationForm({
  error,
  initialComments,
  initialOutcome,
  isPending,
  onSave,
}: {
  error: Error | null;
  initialOutcome: "NOT_REVIEWED" | "VERIFIED" | "DISCREPANCY";
  initialComments: string;
  isPending: boolean;
  onSave(input: { outcome: "VERIFIED" | "DISCREPANCY"; comments?: string | null }): Promise<unknown>;
}) {
  const [outcome, setOutcome] = useState<"VERIFIED" | "DISCREPANCY" | "">(
    initialOutcome === "NOT_REVIEWED" ? "" : initialOutcome,
  );
  const [comments, setComments] = useState(initialComments);
  const [validationError, setValidationError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!outcome) {
      setValidationError("Select an internal verification outcome.");
      return;
    }
    setValidationError("");
    try {
      await onSave({ outcome, comments: comments.trim() || null });
    } catch {
      return;
    }
  }

  return (
    <form className="space-y-3 rounded-md border p-3" onSubmit={(event) => void handleSubmit(event)}>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium">Internal verification outcome</span>
        <select
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          onChange={(event) => {
            const next = event.target.value;
            setOutcome(next === "VERIFIED" || next === "DISCREPANCY" ? next : "");
          }}
          value={outcome}
        >
          <option value="">Select an outcome</option>
          <option value="VERIFIED">Verified</option>
          <option value="DISCREPANCY">Discrepancy</option>
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium">Verification comments (optional)</span>
        <textarea
          className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          maxLength={4000}
          onChange={(event) => setComments(event.target.value)}
          value={comments}
        />
      </label>
      {validationError && <p className="text-sm text-destructive" role="alert">{validationError}</p>}
      <PlatformMutationError error={error} />
      <Button disabled={isPending} size="sm" type="submit">
        {isPending ? "Saving verification..." : "Save internal verification"}
      </Button>
    </form>
  );
}

function ReviewActions({
  error,
  isPending,
  onReview,
  status,
}: {
  error: Error | null;
  isPending: boolean;
  onReview(input: { action: ReviewAction; comments?: string; reason?: string }): Promise<unknown>;
  status: SchoolRegistrationWorkflowStatus;
}) {
  const [pendingAction, setPendingAction] = useState<Exclude<ReviewAction, "START_REVIEW"> | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [comments, setComments] = useState("");
  const [validationError, setValidationError] = useState("");

  async function runReview(action: ReviewAction) {
    if (action !== "START_REVIEW" && !pendingAction) {
      setPendingAction(action);
      setValidationError("");
      return;
    }
    if (
      (action === "REQUEST_CHANGES" || action === "REJECT") &&
      !reason.trim()
    ) {
      setValidationError("A reason is required for this decision.");
      return;
    }
    setValidationError("");
    try {
      await onReview({
        action,
        ...(comments.trim() ? { comments: comments.trim() } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      setPendingAction(null);
      setReason("");
      setComments("");
    } catch {
      return;
    }
  }

  if (status !== "SUBMITTED" && status !== "UNDER_REVIEW") return null;

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-base">Registration review actions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {status === "SUBMITTED" ? (
          <Button disabled={isPending} onClick={() => void runReview("START_REVIEW")} type="button">
            {isPending ? "Starting review..." : "Start review"}
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setPendingAction("REQUEST_CHANGES");
                setValidationError("");
              }}
              type="button"
              variant="outline"
            >
              Request changes
            </Button>
            <Button
              onClick={() => {
                setPendingAction("APPROVE");
                setValidationError("");
              }}
              type="button"
            >
              Approve registration
            </Button>
            <Button
              className="text-destructive"
              onClick={() => {
                setPendingAction("REJECT");
                setValidationError("");
              }}
              type="button"
              variant="outline"
            >
              Reject registration
            </Button>
          </div>
        )}
        {pendingAction && (
          <div className="space-y-3 rounded-md border border-primary/30 bg-muted/30 p-4">
            <p className="text-sm">
              Confirm {pendingAction === "APPROVE" ? "approval" : pendingAction === "REJECT" ? "rejection" : "request for changes"}?
              Approval will not activate the school or provision an owner.
            </p>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">
                Reason{pendingAction !== "APPROVE" ? " (required)" : " (optional)"}
              </span>
              <textarea
                className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                maxLength={4000}
                onChange={(event) => setReason(event.target.value)}
                value={reason}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Comments (optional)</span>
              <textarea
                className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                maxLength={4000}
                onChange={(event) => setComments(event.target.value)}
                value={comments}
              />
            </label>
            {validationError && <p className="text-sm text-destructive" role="alert">{validationError}</p>}
            <PlatformMutationError error={error} />
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={isPending}
                onClick={() => void runReview(pendingAction)}
                type="button"
              >
                {isPending ? "Saving decision..." : "Confirm decision"}
              </Button>
              <Button
                onClick={() => setPendingAction(null)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
        {!pendingAction && <PlatformMutationError error={error} />}
      </CardContent>
    </Card>
  );
}
