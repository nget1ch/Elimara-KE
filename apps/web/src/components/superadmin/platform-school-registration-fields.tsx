import type { ReactNode } from "react";
import type {
  PlatformPlan,
  PlatformSchool,
  PlatformSchoolRegistrationProfile,
  SchoolRegistrationOwnership,
  SchoolRegistrationType,
  SchoolRegulatoryStatus,
} from "@/lib/api/platform-types";

type Props = {
  mode: "create" | "edit";
  school?: PlatformSchool | null;
  registration?: PlatformSchoolRegistrationProfile | null;
  plans?: PlatformPlan[];
  plansLoading?: boolean;
};

const inputClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const textAreaClassName =
  "min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function FieldLabel({
  children,
  requiredBeforeSubmission = false,
}: {
  children: string;
  requiredBeforeSubmission?: boolean;
}) {
  return (
    <span className="text-xs font-medium">
      {children}
      {requiredBeforeSubmission && (
        <>
          <span aria-hidden="true" className="ml-1 text-destructive">
            *
          </span>
          <span className="sr-only"> (required before submission)</span>
        </>
      )}
    </span>
  );
}

function dateInputValue(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-lg border p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function PlatformSchoolRegistrationFields({
  mode,
  school,
  registration,
  plans = [],
  plansLoading = false,
}: Props) {
  const regulatory = registration?.regulatoryRecord;
  const edit = mode === "edit";

  return (
    <div className="space-y-4">
      <FormSection title="1. School information">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 sm:col-span-2">
            <FieldLabel requiredBeforeSubmission>Official school name</FieldLabel>
            <input
              autoComplete="organization"
              className={inputClassName}
              defaultValue={school?.name ?? ""}
              maxLength={200}
              name="name"
              required
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Ownership</FieldLabel>
            <select
              className={inputClassName}
              defaultValue={registration?.ownership ?? ""}
              name="ownership"
            >
              <option value="">Select ownership</option>
              <option value="PUBLIC">Public</option>
              <option value="PRIVATE">Private</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>School type</FieldLabel>
            <select
              className={inputClassName}
              defaultValue={registration?.schoolType ?? ""}
              name="schoolType"
            >
              <option value="">Select school type</option>
              <option value="DAY">Day</option>
              <option value="BOARDING">Boarding</option>
              <option value="MIXED">Mixed</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>County</FieldLabel>
            <input
              autoComplete="address-level1"
              className={inputClassName}
              defaultValue={registration?.county ?? ""}
              maxLength={100}
              name="county"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Sub-county</FieldLabel>
            <input
              autoComplete="address-level2"
              className={inputClassName}
              defaultValue={registration?.subCounty ?? ""}
              maxLength={100}
              name="subCounty"
            />
          </label>
          <label className="block space-y-1.5 sm:col-span-2">
            <FieldLabel requiredBeforeSubmission>Physical location</FieldLabel>
            <textarea
              autoComplete="street-address"
              className={textAreaClassName}
              defaultValue={registration?.physicalLocation ?? ""}
              maxLength={500}
              name="physicalLocation"
              rows={2}
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>School phone</FieldLabel>
            <input
              autoComplete="tel"
              className={inputClassName}
              defaultValue={school?.contactPhone ?? ""}
              maxLength={40}
              name="contactPhone"
              type="tel"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>School email (optional)</FieldLabel>
            <input
              autoComplete="email"
              className={inputClassName}
              defaultValue={school?.contactEmail ?? ""}
              maxLength={320}
              name="contactEmail"
              type="email"
            />
          </label>
        </div>
      </FormSection>

      <FormSection title="2. Ownership and leadership">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 sm:col-span-2">
            <FieldLabel requiredBeforeSubmission>Owner, proprietor, or sponsoring body</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={registration?.ownerOrSponsor ?? ""}
              maxLength={200}
              name="ownerOrSponsor"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Headteacher's full name</FieldLabel>
            <input
              autoComplete="name"
              className={inputClassName}
              defaultValue={registration?.headteacherFullName ?? ""}
              maxLength={200}
              name="headteacherFullName"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Headteacher's phone</FieldLabel>
            <input
              autoComplete="tel"
              className={inputClassName}
              defaultValue={registration?.headteacherPhone ?? ""}
              maxLength={40}
              name="headteacherPhone"
              type="tel"
            />
          </label>
          <label className="block space-y-1.5 sm:col-span-2">
            <FieldLabel>Headteacher's email (optional)</FieldLabel>
            <input
              autoComplete="email"
              className={inputClassName}
              defaultValue={registration?.headteacherEmail ?? ""}
              maxLength={320}
              name="headteacherEmail"
              type="email"
            />
          </label>
        </div>
      </FormSection>

      <FormSection title="3. Basic school details">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <FieldLabel>Education level</FieldLabel>
            <input className={inputClassName} readOnly value="Primary" />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Curriculum (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={registration?.curriculum ?? ""}
              maxLength={120}
              name="curriculum"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Approximate learner count (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={registration?.approximateLearnerCount ?? ""}
              min={0}
              name="approximateLearnerCount"
              step={1}
              type="number"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Approximate teacher count (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={registration?.approximateTeacherCount ?? ""}
              min={0}
              name="approximateTeacherCount"
              step={1}
              type="number"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Approximate non-teaching staff count (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={registration?.approximateNonTeachingCount ?? ""}
              min={0}
              name="approximateNonTeachingCount"
              step={1}
              type="number"
            />
          </label>
        </div>
      </FormSection>

      <FormSection title="4. Registration details">
        <p className="text-sm leading-6 text-muted-foreground">
          Regulatory information is recorded separately from Elimara's review outcome. Elimara
          does not grant statutory school registration.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <FieldLabel>Ministry registration number (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={regulatory?.registrationNumber ?? ""}
              maxLength={120}
              name="registrationNumber"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Regulatory status</FieldLabel>
            <select
              className={inputClassName}
              defaultValue={regulatory?.status ?? ""}
              name="regulatoryStatus"
            >
              <option value="">Select regulatory status</option>
              <option value="REGISTERED">Registered</option>
              <option value="PENDING">Pending</option>
              <option value="NOT_REGISTERED">Not registered</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Issuing authority (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={regulatory?.issuingAuthority ?? ""}
              maxLength={160}
              name="issuingAuthority"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Certificate type/details (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={regulatory?.certificateType ?? ""}
              maxLength={120}
              name="certificateType"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Certificate issue date (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={dateInputValue(regulatory?.certificateIssueDate)}
              name="certificateIssueDate"
              type="date"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel>Certificate expiry date (optional)</FieldLabel>
            <input
              className={inputClassName}
              defaultValue={dateInputValue(regulatory?.certificateExpiryDate)}
              name="certificateExpiryDate"
              type="date"
            />
          </label>
        </div>
      </FormSection>

      <FormSection title="5. Elimara platform setup">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Primary contact person</FieldLabel>
            <input
              autoComplete="name"
              className={inputClassName}
              defaultValue={registration?.primaryContactPerson ?? ""}
              maxLength={200}
              name="primaryContactPerson"
            />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel requiredBeforeSubmission>Primary contact phone</FieldLabel>
            <input
              autoComplete="tel"
              className={inputClassName}
              defaultValue={registration?.primaryContactPhone ?? ""}
              maxLength={40}
              name="primaryContactPhone"
              type="tel"
            />
          </label>
          {!edit && (
            <label className="block space-y-1.5 sm:col-span-2">
              <FieldLabel requiredBeforeSubmission>Active subscription plan</FieldLabel>
              <select
                className={inputClassName}
                defaultValue=""
                disabled={plansLoading || plans.length === 0}
                name="planId"
              >
                <option value="">
                  {plansLoading
                    ? "Loading active plans..."
                    : plans.length === 0
                      ? "No active plans available"
                      : "Select an active plan"}
                </option>
                {plans.filter((plan) => plan.active).map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name} ({plan.code}) — {plan.description || "No description"} —{" "}
                    {Object.entries(plan.entitlements)
                      .map(([key, value]) => `${key}: ${String(value)}`)
                      .join(", ") || "No entitlement details"}
                  </option>
                ))}
              </select>
              <span className="block text-xs leading-5 text-muted-foreground">
                Only existing active plans are available. Plan eligibility is also enforced by the
                server.
              </span>
            </label>
          )}
          <div className="space-y-1.5">
            <FieldLabel>Registration date</FieldLabel>
            <p className="flex min-h-10 items-center text-sm text-muted-foreground">
              {edit && registration ? dateInputValue(registration.createdAt) : "Generated by the backend"}
            </p>
          </div>
          <div className="space-y-1.5">
            <FieldLabel>Operational school status</FieldLabel>
            <p className="flex min-h-10 items-center text-sm font-medium">
              {school?.status ?? "SUSPENDED"}
            </p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <FieldLabel>Elimara registration workflow</FieldLabel>
            <p className="flex min-h-10 items-center text-sm font-medium">
              {registration?.workflowStatus ?? "DRAFT"}
            </p>
          </div>
        </div>
      </FormSection>
    </div>
  );
}

export type SchoolRegistrationFormValues = {
  name: string;
  contactEmail: string;
  contactPhone: string;
  planId: string;
  registration: {
    ownership: SchoolRegistrationOwnership | null;
    schoolType: SchoolRegistrationType | null;
    county: string | null;
    subCounty: string | null;
    physicalLocation: string | null;
    ownerOrSponsor: string | null;
    headteacherFullName: string | null;
    headteacherPhone: string | null;
    headteacherEmail: string | null;
    curriculum: string | null;
    approximateLearnerCount: number | null;
    approximateTeacherCount: number | null;
    approximateNonTeachingCount: number | null;
    primaryContactPerson: string | null;
    primaryContactPhone: string | null;
    regulatory: {
      registrationNumber: string | null;
      status: SchoolRegulatoryStatus | null;
      issuingAuthority: string | null;
      certificateType: string | null;
      certificateIssueDate: string | null;
      certificateExpiryDate: string | null;
    };
  };
};

export type CreateSchoolRegistrationInput = {
  name: string;
  contactEmail?: string;
  contactPhone?: string;
  planId: string;
  registration: SchoolRegistrationFormValues["registration"];
};

export type SchoolRegistrationDraftInput = {
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  registration: SchoolRegistrationFormValues["registration"];
};

function formString(data: FormData, name: string) {
  return String(data.get(name) ?? "").trim();
}

function nullableString(data: FormData, name: string) {
  return formString(data, name) || null;
}

function parseEnum<T extends string>(value: string, options: readonly T[]): T | null {
  return options.find((option) => option === value) ?? null;
}

function countValue(data: FormData, name: string) {
  const value = formString(data, name);
  return value ? Number(value) : null;
}

export function readSchoolRegistrationForm(form: HTMLFormElement): SchoolRegistrationFormValues {
  const data = new FormData(form);
  return {
    name: formString(data, "name"),
    contactEmail: formString(data, "contactEmail").toLowerCase(),
    contactPhone: formString(data, "contactPhone"),
    planId: formString(data, "planId"),
    registration: {
      ownership: parseEnum(formString(data, "ownership"), ["PUBLIC", "PRIVATE"]),
      schoolType: parseEnum(formString(data, "schoolType"), ["DAY", "BOARDING", "MIXED"]),
      county: nullableString(data, "county"),
      subCounty: nullableString(data, "subCounty"),
      physicalLocation: nullableString(data, "physicalLocation"),
      ownerOrSponsor: nullableString(data, "ownerOrSponsor"),
      headteacherFullName: nullableString(data, "headteacherFullName"),
      headteacherPhone: nullableString(data, "headteacherPhone"),
      headteacherEmail: nullableString(data, "headteacherEmail"),
      curriculum: nullableString(data, "curriculum"),
      approximateLearnerCount: countValue(data, "approximateLearnerCount"),
      approximateTeacherCount: countValue(data, "approximateTeacherCount"),
      approximateNonTeachingCount: countValue(data, "approximateNonTeachingCount"),
      primaryContactPerson: nullableString(data, "primaryContactPerson"),
      primaryContactPhone: nullableString(data, "primaryContactPhone"),
      regulatory: {
        registrationNumber: nullableString(data, "registrationNumber"),
        status: parseEnum(formString(data, "regulatoryStatus"), [
          "REGISTERED",
          "PENDING",
          "NOT_REGISTERED",
        ]),
        issuingAuthority: nullableString(data, "issuingAuthority"),
        certificateType: nullableString(data, "certificateType"),
        certificateIssueDate: nullableString(data, "certificateIssueDate"),
        certificateExpiryDate: nullableString(data, "certificateExpiryDate"),
      },
    },
  };
}

export function validateSchoolRegistrationForm(
  values: SchoolRegistrationFormValues,
  options: { requirePlan: boolean; requireSubmissionFields?: boolean },
): string | null {
  if (!values.name || values.name.length > 200) {
    return "Enter an official school name (up to 200 characters).";
  }
  if (options.requirePlan && !values.planId) {
    return "Select an active subscription plan.";
  }
  for (const [label, value] of [
    ["School email", values.contactEmail],
    ["Headteacher's email", values.registration.headteacherEmail ?? ""],
  ]) {
    if (value && (value.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
      return `Enter a valid ${label.toLowerCase()} (up to 320 characters).`;
    }
  }
  for (const [label, value] of [
    ["School phone", values.contactPhone],
    ["Headteacher's phone", values.registration.headteacherPhone ?? ""],
    ["Primary contact phone", values.registration.primaryContactPhone ?? ""],
  ]) {
    if (value && (value.length < 7 || value.length > 40)) {
      return `Enter ${label.toLowerCase()} with 7 to 40 characters.`;
    }
  }
  const countFields = [
    ["Approximate learner count", values.registration.approximateLearnerCount],
    ["Approximate teacher count", values.registration.approximateTeacherCount],
    ["Approximate non-teaching staff count", values.registration.approximateNonTeachingCount],
  ] as const;
  for (const [label, value] of countFields) {
    if (value !== null && (!Number.isInteger(value) || value < 0)) {
      return `${label} must be a non-negative whole number.`;
    }
  }
  const { certificateIssueDate, certificateExpiryDate } = values.registration.regulatory;
  if (certificateIssueDate && certificateExpiryDate && certificateExpiryDate < certificateIssueDate) {
    return "Certificate expiry date must be on or after the issue date.";
  }
  if (options.requireSubmissionFields) {
    const required: Array<[string, string | null]> = [
      ["School phone", values.contactPhone || null],
      ["Ownership", values.registration.ownership],
      ["School type", values.registration.schoolType],
      ["County", values.registration.county],
      ["Sub-county", values.registration.subCounty],
      ["Physical location", values.registration.physicalLocation],
      ["Owner, proprietor, or sponsoring body", values.registration.ownerOrSponsor],
      ["Headteacher's full name", values.registration.headteacherFullName],
      ["Headteacher's phone", values.registration.headteacherPhone],
      ["Regulatory status", values.registration.regulatory.status],
      ["Primary contact person", values.registration.primaryContactPerson],
      ["Primary contact phone", values.registration.primaryContactPhone],
    ];
    const missing = required.filter(([, value]) => !value?.trim()).map(([label]) => label);
    if (missing.length > 0) {
      return `Complete these fields before submission: ${missing.join(", ")}.`;
    }
  }
  return null;
}

export function toSchoolRegistrationDraft(
  values: SchoolRegistrationFormValues,
): SchoolRegistrationDraftInput {
  return {
    name: values.name,
    contactEmail: values.contactEmail || null,
    contactPhone: values.contactPhone || null,
    registration: values.registration,
  };
}

export function toCreateSchoolRegistration(
  values: SchoolRegistrationFormValues,
): CreateSchoolRegistrationInput {
  return {
    name: values.name,
    ...(values.contactEmail ? { contactEmail: values.contactEmail } : {}),
    ...(values.contactPhone ? { contactPhone: values.contactPhone } : {}),
    planId: values.planId,
    registration: values.registration,
  };
}
