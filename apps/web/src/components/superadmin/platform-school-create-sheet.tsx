import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import {
  PlatformMutationError,
  PlatformQueryError,
} from "@/components/superadmin/platform-query-error";
import {
  PlatformSchoolRegistrationFields,
  readSchoolRegistrationForm,
  toCreateSchoolRegistration,
  validateSchoolRegistrationForm,
} from "@/components/superadmin/platform-school-registration-fields";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { apiRequest } from "@/lib/api/client";
import type { PlatformPage, PlatformPlan } from "@/lib/api/platform-types";

type CreateSchoolInput = ReturnType<typeof toCreateSchoolRegistration>;

type PlatformSchoolCreateSheetProps = {
  error: Error | null;
  isPending: boolean;
  onCreate(input: CreateSchoolInput): Promise<void>;
  /** Text of the button that opens the registration workflow. */
  triggerLabel?: string;
};

async function loadActivePlans(signal: AbortSignal) {
  const plans: PlatformPlan[] = [];
  let offset = 0;
  let total = 0;
  do {
    const page = await apiRequest<PlatformPage<PlatformPlan>>(
      `/platform/plans?limit=100&offset=${offset}&active=true`,
      { signal },
    );
    plans.push(...page.data.filter((plan) => plan.active));
    total = page.meta.total;
    if (page.data.length === 0) break;
    offset += page.meta.limit;
  } while (offset < total);
  return plans;
}

export function PlatformSchoolCreateSheet({
  error,
  isPending,
  onCreate,
  triggerLabel = "Add school",
}: PlatformSchoolCreateSheetProps) {
  const [open, setOpen] = useState(false);
  const [validationError, setValidationError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const plans = useQuery({
    queryKey: ["platform-active-plans-for-school-registration"],
    queryFn: ({ signal }) => loadActivePlans(signal),
    enabled: open,
    retry: false,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readSchoolRegistrationForm(event.currentTarget);
    const problem = validateSchoolRegistrationForm(values, { requirePlan: true });
    if (problem) {
      setValidationError(problem);
      return;
    }

    try {
      await onCreate(toCreateSchoolRegistration(values));
    } catch {
      return;
    }
    formRef.current?.reset();
    setValidationError("");
    setOpen(false);
  }

  return (
    <Sheet
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) setValidationError("");
      }}
      open={open}
    >
      <SheetTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          {triggerLabel}
        </Button>
      </SheetTrigger>
      <SheetContent
        aria-describedby="platform-school-create-description"
        className="w-full overflow-y-auto sm:max-w-2xl"
        side="right"
      >
        <div className="space-y-2 pr-8">
          <SheetTitle>Register a primary school</SheetTitle>
          <SheetDescription id="platform-school-create-description">
            Create an incomplete draft with the school tenant in SUSPENDED status. A subscription
            plan is required; the remaining registration information can be completed later.
            Creating a school does not invite an owner or grant school access.
          </SheetDescription>
        </div>

        <form
          className="mt-7 space-y-5"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
          ref={formRef}
        >
          <PlatformSchoolRegistrationFields
            mode="create"
            plans={plans.data}
            plansLoading={plans.isPending}
          />
          {plans.isError && (
            <PlatformQueryError
              error={plans.error}
              onRetry={() => void plans.refetch()}
              resource="active subscription plans"
            />
          )}
          {plans.isSuccess && plans.data.length === 0 && (
            <p className="text-sm text-destructive" role="alert">
              No active subscription plans are available. An active plan must be available before
              registering a school.
            </p>
          )}
          {validationError && (
            <p className="text-sm text-destructive" role="alert">
              {validationError}
            </p>
          )}
          <PlatformMutationError error={error} />
          <Button
            className="w-full"
            disabled={isPending || plans.isPending || !plans.data?.length}
            type="submit"
          >
            {isPending ? "Creating registration draft..." : "Create suspended school draft"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
