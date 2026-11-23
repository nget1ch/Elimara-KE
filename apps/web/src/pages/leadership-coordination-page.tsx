import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { useAcademicPeriodSelection } from "@/components/dashboard/use-academic-period-selection";
import { PageHeader } from "@/components/layout/page-header";
import { MattersPanel } from "@/components/leadership-coordination/matters-panel";
import { ReportsPanel } from "@/components/leadership-coordination/reports-panel";
import { TasksPanel } from "@/components/leadership-coordination/tasks-panel";
import { Button } from "@/components/ui/button";
import { UnauthorizedState } from "@/components/ui/data-states";
import { leadershipPermissions as keys } from "@/lib/api/leadership";

type Tab = "reports" | "tasks" | "matters";

/**
 * Leadership coordination (TD-9 Stage 1): Deputy-to-Headteacher reports, delegated tasks and
 * matters. Each tab appears only with its server-returned permissions, and every action is
 * authorized again by the server. Nothing here sends notifications.
 */
export function LeadershipCoordinationPage() {
  const { school } = useAuth();
  const granted = new Set(school?.permissions ?? []);
  const has = (key: string) => granted.has(key);
  const canSubmit = has(keys.reportsSubmit);
  const canReview = has(keys.reportsReview);
  const canAssign = has(keys.tasksAssign);
  const canWork = has(keys.tasksWork);
  const canRaise = has(keys.mattersRaise);
  const canRespond = has(keys.mattersRespond);
  const academicPeriod = useAcademicPeriodSelection(
    canSubmit && has("academics.configuration.read"),
  );

  const tabs = (
    [
      ["reports", "Reports", canSubmit || canReview],
      ["tasks", "Delegated tasks", canAssign || canWork],
      ["matters", "Matters", canRaise || canRespond],
    ] as const
  ).filter(([, , visible]) => visible);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const active = tabs.find(([key]) => key === chosen)?.[0] ?? tabs[0]?.[0];

  if (!active) {
    return (
      <UnauthorizedState
        description="The server-returned school permissions do not include leadership reporting, tasks or matters."
        title="Leadership coordination unavailable"
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        description="Reports to the Headteacher, delegated tasks and matters between school leaders. Submitted reports cannot be changed."
        eyebrow={<p className="text-sm font-medium text-primary">Leadership</p>}
        title="Leadership coordination"
      />
      <p
        className="max-w-3xl rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm"
        data-testid="leadership-privacy-note"
      >
        Write summaries and counts only. Do not include student names, safeguarding or disciplinary
        details, or staff HR details. Welfare and discipline records are not part of Elimara yet.
      </p>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Leadership coordination sections</legend>
        {tabs.map(([key, label]) => (
          <Button
            aria-pressed={active === key}
            key={key}
            onClick={() => setChosen(key)}
            type="button"
            variant={active === key ? "default" : "outline"}
          >
            {label}
          </Button>
        ))}
      </fieldset>
      {active === "reports" && (
        <ReportsPanel academicPeriod={academicPeriod} canReview={canReview} canSubmit={canSubmit} />
      )}
      {active === "tasks" && <TasksPanel canAssign={canAssign} canWork={canWork} />}
      {active === "matters" && <MattersPanel canRaise={canRaise} />}
    </div>
  );
}
