import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CirclePause,
  CircleSlash,
  type LucideIcon,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { Link } from "react-router";
import { DashboardLoadingSkeleton } from "@/components/dashboard/dashboard-primitives";
import { SummaryCard, type SummaryCardItem } from "@/components/dashboard/summary-card";
import { PageHeader } from "@/components/layout/page-header";
import { PlatformPerformanceChart } from "@/components/superadmin/platform-performance-chart";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { usePlatformAccess } from "@/components/superadmin/superadmin-access-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/data-states";
import { hasPlatformCapability } from "@/config/platform-capabilities";
import { getSuperadminSidebarSections } from "@/config/superadmin-navigation";
import { apiRequest } from "@/lib/api/client";
import type { PlatformAuditEvent, PlatformPage, PlatformSummary } from "@/lib/api/platform-types";

/** Each card is one canonical school lifecycle status from the platform summary. */
function lifecycleCards(summary: PlatformSummary): SummaryCardItem[] {
  return [
    {
      title: "Active schools",
      description: "Schools whose lifecycle status is Active",
      icon: Building2,
      value: summary.schools.ACTIVE,
    },
    {
      title: "Paused schools",
      description: "Schools whose lifecycle status is Paused",
      icon: CirclePause,
      value: summary.schools.PAUSED,
    },
    {
      title: "Suspended schools",
      description: "Schools whose lifecycle status is Suspended",
      icon: ShieldOff,
      value: summary.schools.SUSPENDED,
    },
    {
      title: "Closed schools",
      description: "Schools whose lifecycle status is Closed",
      icon: CircleSlash,
      value: summary.schools.CLOSED,
    },
  ];
}

export function SuperadminOverviewPage() {
  const { role } = usePlatformAccess();
  const canReadAudit = hasPlatformCapability(role, "readAuditEvents");
  const canReadSchools = hasPlatformCapability(role, "readSchools");
  const administration = getSuperadminSidebarSections(role).administration;
  const summary = useQuery({
    queryKey: ["platform-summary"],
    queryFn: ({ signal }) => apiRequest<{ data: PlatformSummary }>("/platform/summary", { signal }),
    retry: false,
  });
  const activity = useQuery({
    queryKey: ["platform-audit-events", "recent"],
    queryFn: ({ signal }) =>
      apiRequest<PlatformPage<PlatformAuditEvent>>("/platform/audit-events?limit=5&offset=0", {
        signal,
      }),
    enabled: canReadAudit,
    retry: false,
  });

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        actions={
          <Button
            disabled={summary.isFetching || (canReadAudit && activity.isFetching)}
            onClick={() => {
              void summary.refetch();
              if (canReadAudit) void activity.refetch();
            }}
            size="sm"
            variant="outline"
          >
            {summary.isFetching || (canReadAudit && activity.isFetching)
              ? "Refreshing overview..."
              : "Refresh overview"}
          </Button>
        }
        description="Live school lifecycle counts, registration history and recorded revenue from the protected platform APIs. No demo figures are shown."
        eyebrow={
          <Badge className="w-fit gap-1.5" variant="secondary">
            <ShieldCheck aria-hidden="true" className="size-3.5" />
            Server-verified platform access
          </Badge>
        }
        title="Platform overview"
      />

      <section aria-label="School lifecycle" className="space-y-3">
        {summary.isPending ? (
          <DashboardLoadingSkeleton rows={4} />
        ) : summary.isError ? (
          <PlatformQueryError
            error={summary.error}
            onRetry={() => void summary.refetch()}
            resource="the platform overview"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {lifecycleCards(summary.data.data).map((item) => (
              <SummaryCard item={item} key={item.title} />
            ))}
          </div>
        )}
      </section>

      <PlatformPerformanceChart
        canReadRevenue={hasPlatformCapability(role, "readPayments")}
        canReadSchools={canReadSchools}
      />

      {administration.length > 0 && (
        <section aria-labelledby="platform-administration-heading" className="space-y-3">
          <div>
            <h2 className="text-base font-semibold" id="platform-administration-heading">
              Administration
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Platform tools available to your role.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {administration.map((item) => (
              <PlatformShortcut
                description={item.description}
                href={item.href}
                icon={item.icon}
                key={item.href}
                label={item.label}
              />
            ))}
          </div>
        </section>
      )}

      {canReadAudit && (
        <section aria-label="Recent platform activity">
          <Card className="shadow-none">
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                  <Activity aria-hidden="true" className="size-[18px]" />
                </span>
                <div className="space-y-1">
                  <CardTitle aria-level={3} className="text-sm" role="heading">
                    Recent platform activity
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Latest events allowed for your platform role.
                  </p>
                </div>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/superadmin/audit-logs">View audit events</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {activity.isPending ? (
                <DashboardLoadingSkeleton rows={3} />
              ) : activity.isError ? (
                <PlatformQueryError
                  error={activity.error}
                  onRetry={() => void activity.refetch()}
                  resource="recent platform activity"
                />
              ) : activity.data.data.length === 0 ? (
                <EmptyState
                  description="No platform audit events were returned."
                  title="No recent activity"
                />
              ) : (
                <ul className="divide-y rounded-lg border">
                  {activity.data.data.map((event) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      key={event.id}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{event.eventType}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {new Date(event.occurredAt).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant={event.outcome === "SUCCESS" ? "secondary" : "outline"}>
                        {event.outcome}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}

function PlatformShortcut({
  description,
  href,
  icon: Icon,
  label,
}: {
  description: string;
  href: string;
  icon: LucideIcon;
  label: string;
}) {
  return (
    <Link
      className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      to={href}
    >
      <Card className="h-full shadow-none transition-colors group-hover:border-primary/40 group-hover:bg-muted/30">
        <CardContent className="flex h-full items-start justify-between gap-3 p-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <Icon aria-hidden="true" className="size-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{label}</span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                {description}
              </span>
            </span>
          </div>
          <ArrowUpRight
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
          />
        </CardContent>
      </Card>
    </Link>
  );
}
