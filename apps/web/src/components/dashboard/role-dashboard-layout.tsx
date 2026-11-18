import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, CircleAlert, LockKeyhole, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import {
  schoolLeadershipRoleLabels,
  useVerifiedLeadershipRole,
} from "@/components/leadership/verified-leadership-role";
import { Card, CardContent } from "@/components/ui/card";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";

export type RoleDashboardModule = {
  href: string;
  name: string;
  /** Overrides the shared navigation description, for example with read-only wording. */
  description?: string;
};

export function RoleDashboardLayout({
  title,
  description,
  modules,
  unavailableCapabilities,
  icon: RoleIcon,
  welcomeMessage,
  moduleSectionTitle = "Relevant school modules",
  emptyModulesMessage = "No school-wide modules are used to infer personal student or guardian access.",
  children,
}: {
  title: string;
  description: string;
  modules: readonly RoleDashboardModule[];
  unavailableCapabilities: readonly string[];
  icon: LucideIcon;
  welcomeMessage?: string;
  moduleSectionTitle?: string;
  emptyModulesMessage?: string;
  children?: ReactNode;
}) {
  const { school } = useAuth();
  const verifiedRole = useVerifiedLeadershipRole();
  const visibleItems = getVisibleSchoolNavigationItems(school);
  const moduleItems = modules.map((module) => ({
    ...module,
    navigationItem: visibleItems.find((item) => item.href === module.href),
  }));
  const availableModules = moduleItems.filter((module) => module.navigationItem);
  const unavailableModules = moduleItems.filter((module) => !module.navigationItem);

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="relative overflow-hidden rounded-2xl border bg-card">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-0 hidden w-1/3 bg-gradient-to-l from-primary/10 to-transparent sm:block"
        />
        <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <RoleIcon aria-hidden="true" className="size-6" />
            </div>
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-medium text-primary">
                {welcomeMessage ? title : "School dashboard"}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {welcomeMessage ?? title}
              </h1>
              <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>
            </div>
          </div>
          <div className="shrink-0 rounded-lg border bg-background/80 px-3 py-2 text-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Current school
            </p>
            <p className="mt-1 max-w-56 truncate font-medium">
              {school?.name ?? "No school selected"}
            </p>
          </div>
        </div>
      </header>

      {verifiedRole ? (
        <section
          aria-label="Dashboard routing and authorization status"
          className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:p-5"
          role="status"
        >
          <ShieldCheck
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-emerald-700 dark:text-emerald-400"
          />
          <div>
            <p className="text-sm font-semibold">
              Verified role: {schoolLeadershipRoleLabels[verifiedRole]}
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              The server confirmed this school role for {school?.name ?? "this school"}. The role
              only selects this dashboard; every module and action still enforces its own server
              permissions.
            </p>
          </div>
        </section>
      ) : (
        <section
          aria-label="Dashboard routing and authorization status"
          className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-5"
          role="status"
        >
          <LockKeyhole
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-400"
          />
          <div>
            <p className="text-sm font-semibold">Not available as an authorized role dashboard</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              The authenticated school context currently supplies permissions, not a
              server-authorized role or active dashboard. This page is an internal integration
              point; its underlying modules continue to enforce their own server authorization.
            </p>
          </div>
        </section>
      )}

      {children}

      <section aria-labelledby="role-dashboard-modules-heading" className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight" id="role-dashboard-modules-heading">
            {moduleSectionTitle}
          </h2>
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            Links reflect modules visible for the current server-provided permissions; they do not
            establish a role or grant access.
          </p>
        </div>
        {moduleItems.length === 0 ? (
          <p className="rounded-xl border border-dashed p-5 text-sm leading-6 text-muted-foreground">
            {emptyModulesMessage}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {availableModules.map((module) => (
              <Link
                aria-label={`Open ${module.name.toLowerCase()}`}
                className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                key={module.href}
                to={module.href}
              >
                <Card className="h-full transition-colors group-hover:border-primary/40 group-hover:bg-muted/30">
                  <CardContent className="flex h-full min-h-36 flex-col items-start p-4 sm:p-5">
                    <div className="flex w-full items-start justify-between gap-3">
                      <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-foreground">
                        {module.navigationItem?.icon && (
                          <module.navigationItem.icon aria-hidden="true" className="size-5" />
                        )}
                      </div>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-4 text-muted-foreground transition-colors group-hover:text-primary"
                      />
                    </div>
                    <h3 className="mt-4 font-medium">{module.name}</h3>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">
                      {module.description ?? module.navigationItem?.description}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
            {unavailableModules.map((module) => (
              <Card className="h-full border-dashed bg-muted/20 shadow-none" key={module.href}>
                <CardContent className="flex min-h-36 items-start gap-3 p-4 sm:p-5">
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                  />
                  <div>
                    <h3 className="font-medium">{module.name}</h3>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">
                      Unavailable: the server did not return a permission for this module.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {unavailableCapabilities.length > 0 && (
        <section aria-labelledby="role-dashboard-contracts-heading" className="space-y-3">
          <div className="space-y-1">
            <h2
              className="text-lg font-semibold tracking-tight"
              id="role-dashboard-contracts-heading"
            >
              Role-specific data not available
            </h2>
            <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
              These items require an approved server-side identity and data scope; no records are
              inferred or fabricated.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {unavailableCapabilities.map((capability) => (
              <li
                className="rounded-xl border border-dashed bg-muted/20 p-4 text-sm leading-6 text-muted-foreground sm:p-5"
                key={capability}
              >
                {capability}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
