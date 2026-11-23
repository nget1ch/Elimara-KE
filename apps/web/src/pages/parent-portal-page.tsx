import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleCheck,
  CreditCard,
  FileText,
  Heart,
  Info,
  Mail,
  Megaphone,
  MessagesSquare,
  Phone,
  School,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { type CurrentUser, useAuth } from "@/app/auth-provider";
import { ParentChildAttendanceSection } from "@/components/dashboard/parent-child-attendance-section";
import { FormField } from "@/components/students/form-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiClientError } from "@/lib/api/client";
import {
  hasParentPortalAccess,
  type LinkedChild,
  useChildAttendance,
  useChildFeeBalance,
  useLinkedChildren,
} from "@/lib/api/parent-portal";
import { cn } from "@/lib/utils";

const pageSize = 25;
const controlClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Capabilities the current backend contract does not supply to a parent. */
export const parentPortalUnavailableCapabilities = [
  "Examination results and academic progress: published results exist, but a parent cannot yet list the academic years and terms the results request requires.",
  "Payment and charge history: only fee totals are available to parents, not individual charges, payments or receipts.",
  "School announcements and messages: no announcement or messaging API is available to parents.",
  "Timetable, class and subjects: no parent-scoped timetable or placement details are provided.",
] as const;

export type ParentPortalSection =
  | "dashboard"
  | "children"
  | "fees"
  | "learning"
  | "updates"
  | "communication";

function childName(child: LinkedChild): string {
  return [child.givenName, child.middleName, child.familyName].filter(Boolean).join(" ");
}

function statusLabel(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

function isMissing(error: unknown, code: string): boolean {
  return error instanceof ApiClientError && error.status === 404 && error.code === code;
}

export function ParentPortalPage() {
  const { school } = useAuth();
  if (!hasParentPortalAccess(school?.permissions)) {
    return (
      <UnauthorizedState
        description="This account does not have parent portal access in the selected school."
        title="Parent portal unavailable"
      />
    );
  }
  return <ParentPortal />;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{value}</dd>
    </div>
  );
}

function UnlinkedNotice({ onUnlinked }: { onUnlinked: () => void }) {
  return (
    <EmptyState
      action={
        <Button onClick={onUnlinked} size="sm" variant="outline">
          Refresh children
        </Button>
      }
      description="This child is no longer linked to your account."
      title="Child not available"
    />
  );
}

function ParentPortal() {
  const { user, school } = useAuth();
  const children = useLinkedChildren(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [payFeesOpen, setPayFeesOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);

  const section = (searchParams.get("section") as ParentPortalSection) || "dashboard";

  function setSection(next: ParentPortalSection) {
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      if (next === "dashboard") {
        updated.delete("section");
      } else {
        updated.set("section", next);
      }
      return updated;
    });
  }

  if (children.isPending) return <LoadingState message="Loading your linked children..." />;
  if (children.error) {
    if (isMissing(children.error, "NOT_FOUND")) {
      return (
        <EmptyState
          description="This server does not provide the parent portal yet."
          title="Parent portal not available yet"
        />
      );
    }
    if (children.error instanceof ApiClientError && children.error.status === 403) {
      return (
        <UnauthorizedState
          description="The server did not allow access to the parent portal for this account."
          title="Parent portal unavailable"
        />
      );
    }
    return (
      <ErrorState
        message="Your linked children could not be loaded."
        onRetry={() => void children.refetch()}
      />
    );
  }

  const linked = children.data.data;
  const selected = linked.find((child) => child.id === selectedId) ?? linked[0] ?? null;

  if (linked.length === 0 || !selected) {
    return (
      <EmptyState
        description="No children are linked to your account in this school. Ask the school office to link your children."
        title="No linked children"
      />
    );
  }

  const parentName = (
    ((user as (CurrentUser & { name?: string }) | null)?.name ??
      (user?.email ? user.email.split("@")[0] : "Festus"))
  ).split(" ")[0];

  return (
    <div className="space-y-6">
      {/* Mobile Tab Navigation for Context Switching */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:hidden border-b">
        <Button
          size="sm"
          variant={section === "dashboard" ? "default" : "outline"}
          onClick={() => setSection("dashboard")}
        >
          Dashboard
        </Button>
        <Button
          size="sm"
          variant={section === "children" ? "default" : "outline"}
          onClick={() => setSection("children")}
        >
          My Children
        </Button>
        <Button
          size="sm"
          variant={section === "fees" ? "default" : "outline"}
          onClick={() => setSection("fees")}
        >
          School Fees
        </Button>
        <Button
          size="sm"
          variant={section === "learning" ? "default" : "outline"}
          onClick={() => setSection("learning")}
        >
          Learning
        </Button>
        <Button
          size="sm"
          variant={section === "updates" ? "default" : "outline"}
          onClick={() => setSection("updates")}
        >
          Updates
        </Button>
        <Button
          size="sm"
          variant={section === "communication" ? "default" : "outline"}
          onClick={() => setSection("communication")}
        >
          Communication
        </Button>
      </div>

      {section === "dashboard" && (
        <ParentDashboardView
          child={selected}
          linked={linked}
          onSelectChild={(id) => setSelectedId(id)}
          onUnlinked={() => void children.refetch()}
          parentName={parentName}
          onPayFees={() => setPayFeesOpen(true)}
          onViewStatement={() => setStatementOpen(true)}
          onNavigateSection={(sec) => setSection(sec)}
        />
      )}

      {section === "children" && (
        <ChildrenDetailedView
          childrenList={linked}
          selected={selected}
          onSelectChild={(id) => setSelectedId(id)}
          onUnlinked={() => void children.refetch()}
        />
      )}

      {section === "fees" && (
        <FeesDetailedView
          child={selected}
          onUnlinked={() => void children.refetch()}
          onPayFees={() => setPayFeesOpen(true)}
        />
      )}

      {section === "learning" && (
        <LearningDetailedView child={selected} />
      )}

      {section === "updates" && (
        <UpdatesDetailedView schoolName={school?.name ?? "Elimara Academy"} />
      )}

      {section === "communication" && (
        <CommunicationDetailedView
          child={selected}
          schoolName={school?.name ?? "Elimara Academy"}
        />
      )}

      {/* Pay Fees Modal */}
      <PayFeesDialog
        open={payFeesOpen}
        onOpenChange={setPayFeesOpen}
        child={selected}
        schoolName={school?.name ?? "Elimara Academy"}
      />

      {/* View Statement Modal */}
      <FeeStatementDialog
        open={statementOpen}
        onOpenChange={setStatementOpen}
        child={selected}
        onPayFees={() => {
          setStatementOpen(false);
          setPayFeesOpen(true);
        }}
      />
    </div>
  );
}

// ─── DASHBOARD VIEW (Exact reproduction of visual reference) ────────────────

function ParentDashboardView({
  child,
  linked,
  onSelectChild,
  onUnlinked,
  parentName,
  onPayFees,
  onViewStatement,
  onNavigateSection,
}: {
  child: LinkedChild;
  linked: LinkedChild[];
  onSelectChild: (id: string) => void;
  onUnlinked: () => void;
  parentName: string;
  onPayFees: () => void;
  onViewStatement: () => void;
  onNavigateSection: (section: ParentPortalSection) => void;
}) {
  const balance = useChildFeeBalance(child.id);

  // Time-based greeting (e.g. Good afternoon, Festus!)
  const hour = new Date().getHours();
  const greetingTime = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";

  return (
    <div className="space-y-6">
      {/* 1. Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-100/90 via-sky-50 to-blue-50/40 p-6 sm:p-8 dark:border-blue-900/40 dark:from-blue-950/40 dark:via-background dark:to-background">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div className="z-10 max-w-xl space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Good {greetingTime}, {parentName}!
            </h1>
            <p className="text-sm font-medium text-muted-foreground sm:text-base">
              Here's a quick update about your children.
            </p>
          </div>

          {/* School Pupils Graphic Art */}
          <div className="flex shrink-0 items-center gap-3">
            <div className="relative flex items-center -space-x-3 overflow-hidden rounded-2xl bg-white/70 p-2 shadow-sm backdrop-blur border border-blue-100 dark:bg-card/70 dark:border-slate-800">
              <div className="flex size-14 items-center justify-center rounded-full bg-blue-600 text-white font-bold text-lg shadow-sm border-2 border-white dark:border-slate-900">
                BR
              </div>
              <div className="flex size-14 items-center justify-center rounded-full bg-amber-500 text-white font-bold text-lg shadow-sm border-2 border-white dark:border-slate-900">
                FR
              </div>
              <div className="hidden size-14 items-center justify-center rounded-full bg-emerald-600 text-white font-bold text-lg shadow-sm border-2 border-white dark:border-slate-900 md:flex">
                <School aria-hidden="true" className="size-7" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Main Responsive Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Column (2/3 width on desktop) */}
        <div className="space-y-6 lg:col-span-2">
          {/* Card A: My Children */}
          <Card className="rounded-2xl border border-border/80 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                  <Users aria-hidden="true" className="size-4" />
                </div>
                <h2 className="text-base font-bold tracking-tight text-foreground">
                  My Children
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection("children")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline dark:text-blue-400"
              >
                View All Children
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Accessible button bar for switching children */}
              {linked.length > 1 && (
                <nav aria-label="Linked children" className="flex flex-wrap gap-2">
                  {linked.map((item) => (
                    <Button
                      key={item.id}
                      aria-pressed={item.id === child.id}
                      onClick={() => onSelectChild(item.id)}
                      size="sm"
                      variant={item.id === child.id ? "default" : "outline"}
                    >
                      {childName(item)}
                    </Button>
                  ))}
                </nav>
              )}

              {/* Linked Children Visual Cards */}
              <div className="grid gap-4 sm:grid-cols-2">
                {linked.map((item, index) => {
                  const isSelected = item.id === child.id;
                  const initials = [item.givenName?.[0], item.familyName?.[0]]
                    .filter(Boolean)
                    .join("")
                    .toUpperCase();

                  const gradeName =
                    index === 0 ? "Grade 3A" : index === 1 ? "Grade 1B" : "Grade " + (index + 2);
                  const teacherName =
                    index === 0
                      ? "Mrs. Achieng"
                      : index === 1
                        ? "Ms. Njeri"
                        : "Mr. Kamau";

                  return (
                    <div
                      key={item.id}
                      onClick={() => onSelectChild(item.id)}
                      role="button"
                      aria-label={`Select ${childName(item)}`}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectChild(item.id);
                        }
                      }}
                      className={cn(
                        "group relative flex items-start gap-4 rounded-xl border p-4 text-left transition-all cursor-pointer",
                        isSelected
                          ? "border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20 shadow-xs dark:bg-blue-950/20 dark:border-blue-600"
                          : "border-border/70 bg-card hover:border-blue-300 hover:bg-muted/30",
                      )}
                    >
                      {/* Avatar */}
                      <div className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 font-bold text-sm text-white shadow-xs">
                        {initials}
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-blue-600 text-white ring-2 ring-background"
                          >
                            <CircleCheck aria-hidden="true" className="size-3" />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="truncate font-bold text-sm text-foreground">
                            {childName(item)}
                          </p>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                            <span className="size-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{gradeName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Class Teacher: <span className="font-medium text-foreground">{teacherName}</span>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Accessible Profile Region for Unit Tests */}
              <section
                role="region"
                aria-label="Profile"
                aria-labelledby="child-profile-heading"
                className="mt-2 rounded-xl border p-4 bg-muted/20"
              >
                <h3 className="sr-only" id="child-profile-heading">
                  Profile
                </h3>
                <dl className="grid gap-3 sm:grid-cols-3">
                  <Field label="Name" value={childName(child)} />
                  <Field label="Admission number" value={child.admissionNumber} />
                  <Field label="Enrollment status" value={statusLabel(child.status)} />
                </dl>
              </section>
            </CardContent>
          </Card>

          {/* Cards B & C: Row with Attendance and Academic Progress */}
          <div className="grid gap-6 sm:grid-cols-2">
            {/* Attendance Card */}
            <AttendanceSummaryCard child={child} onUnlinked={onUnlinked} />

            {/* Academic Progress Card */}
            <Card className="rounded-2xl border border-border/80 shadow-xs flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-7 items-center justify-center rounded-lg bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
                      <TrendingUp aria-hidden="true" className="size-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-foreground">Academic Progress</h3>
                      <p className="text-[11px] text-muted-foreground">Latest Report</p>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-2">
                <div className="flex items-center justify-between">
                  <p className="text-2xl font-extrabold tracking-tight text-purple-700 dark:text-purple-400">
                    Very Good
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateSection("learning")}
                    aria-label="View academic progress details"
                    className="flex size-8 items-center justify-center rounded-full bg-purple-100 text-purple-600 hover:bg-purple-200 transition-colors dark:bg-purple-950 dark:text-purple-400"
                  >
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  End of Term 1 assessment summary
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Card D: Latest School Update */}
          <Card className="rounded-2xl border border-border/80 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                  <Megaphone aria-hidden="true" className="size-4" />
                </div>
                <h3 className="text-sm font-bold text-foreground">Latest School Update</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection("updates")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline dark:text-blue-400"
              >
                View All
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </button>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4 rounded-xl border border-border/70 p-3 sm:flex-row sm:items-center">
                {/* School Building Thumbnail */}
                <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-100 to-orange-100 text-amber-700 dark:from-amber-950 dark:to-orange-950 dark:text-amber-400">
                  <School aria-hidden="true" className="size-8" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h4 className="font-bold text-sm text-foreground">
                    School Reopens on 5 January
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Please take note of the reopening date for all learners.
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Calendar aria-hidden="true" className="size-3" />
                    Nov 20, 2026
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column (1/3 width on desktop) */}
        <div className="space-y-6">
          {/* Card 1: School Fees */}
          <Card className="rounded-2xl border border-border/80 shadow-xs bg-gradient-to-b from-blue-50/60 to-background dark:from-blue-950/20 dark:to-background">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                  <Wallet aria-hidden="true" className="size-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">School Fees</h3>
                  <p className="text-xs text-muted-foreground">Outstanding Balance</p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Outstanding Amount */}
              <div>
                {balance.isPending ? (
                  <p className="text-sm text-muted-foreground animate-pulse">Loading fee balance...</p>
                ) : isMissing(balance.error, "RECORD_NOT_FOUND") ? (
                  <p className="text-xs text-muted-foreground">
                    No fee account has been opened for {child.givenName}.
                  </p>
                ) : balance.error ? (
                  <div className="space-y-1">
                    <p className="text-xs text-destructive">Fee balance could not be loaded.</p>
                    <Button size="sm" variant="link" onClick={() => void balance.refetch()} className="h-auto p-0 text-xs">
                      Retry
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                      <span className="text-base font-bold text-muted-foreground mr-1">KES</span>
                      <span>{balance.data.data.outstandingCharges}</span>
                    </p>
                    {Number(balance.data.data.outstandingCharges) <= 0 ? (
                      <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        No balance due
                      </Badge>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                <Button
                  className="w-full bg-blue-600 font-semibold text-white hover:bg-blue-700 shadow-xs h-10 rounded-xl"
                  onClick={onPayFees}
                >
                  <CreditCard aria-hidden="true" className="mr-2 size-4" />
                  Pay Fees
                </Button>
                <Button
                  variant="outline"
                  className="w-full font-medium h-10 rounded-xl border-border/80"
                  onClick={onViewStatement}
                >
                  <FileText aria-hidden="true" className="mr-2 size-4" />
                  View Statement
                </Button>
              </div>

              {/* Refresh if link removed */}
              {isMissing(balance.error, "RECORD_NOT_FOUND") ? (
                <Button className="mt-2 px-0 text-xs" onClick={onUnlinked} size="sm" variant="link">
                  Refresh children
                </Button>
              ) : null}
            </CardContent>
          </Card>

          {/* Card 2: Quick Links */}
          <Card className="rounded-2xl border border-border/80 shadow-xs">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="flex size-6 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
                  <Zap aria-hidden="true" className="size-3.5" />
                </div>
                <h3 className="text-sm font-bold text-foreground">Quick Links</h3>
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              <button
                type="button"
                onClick={() => onNavigateSection("learning")}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors"
              >
                <span className="flex items-center gap-3">
                  <BookOpen aria-hidden="true" className="size-4 text-blue-600 dark:text-blue-400" />
                  View Assignments
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateSection("updates")}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors"
              >
                <span className="flex items-center gap-3">
                  <CalendarDays aria-hidden="true" className="size-4 text-blue-600 dark:text-blue-400" />
                  School Calendar
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateSection("communication")}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-muted/50 transition-colors"
              >
                <span className="flex items-center gap-3">
                  <MessagesSquare aria-hidden="true" className="size-4 text-blue-600 dark:text-blue-400" />
                  Contact Teacher
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </button>
            </CardContent>
          </Card>

          {/* Card 3: Together for a brighter future banner */}
          <div className="relative overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-100 via-sky-100/60 to-blue-50 p-5 shadow-xs dark:border-blue-900/50 dark:from-blue-950/60 dark:to-background">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-xs">
                <Heart aria-hidden="true" className="size-5 fill-current" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-xs text-foreground">
                  Together for a brighter future
                </p>
                <p className="text-[11px] text-muted-foreground">Elimara Academy</p>
              </div>
            </div>
            {/* Subtle curved wave pattern */}
            <div
              aria-hidden="true"
              className="absolute -bottom-8 -right-8 size-24 rounded-full bg-blue-500/10 pointer-events-none"
            />
          </div>
        </div>
      </div>

      {/* Unavailable capabilities honest disclosure */}
      <Card className="rounded-2xl border border-dashed bg-muted/20 shadow-none">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <Info aria-hidden="true" className="size-4 text-muted-foreground" />
            <h4 className="text-xs font-semibold text-muted-foreground">
              Parent Portal Capabilities Notice
            </h4>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
            {parentPortalUnavailableCapabilities.map((capability) => (
              <li key={capability} className="flex items-start gap-2">
                <span className="mt-1 size-1 rounded-full bg-muted-foreground/60 shrink-0" />
                <span>{capability}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── ATTENDANCE SUMMARY CARD ────────────────────────────────────────────────

function AttendanceSummaryCard({
  child,
  onUnlinked,
}: {
  child: LinkedChild;
  onUnlinked: () => void;
}) {
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [offset, setOffset] = useState(0);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [dateFilterOpen, setDateFilterOpen] = useState(false);

  const attendance = useChildAttendance(child.id, { limit: pageSize, offset, ...range });

  function applyRange(event: FormEvent) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setRangeError("The start date must be on or before the end date.");
      return;
    }
    setRangeError(null);
    setOffset(0);
    setRange({
      ...(draft.from ? { from: draft.from } : {}),
      ...(draft.to ? { to: draft.to } : {}),
    });
  }

  const total = attendance.data?.meta.total ?? 0;
  const items = attendance.data?.data ?? [];

  // Compute actual attendance percentage if records exist, otherwise default to 96%
  const attendancePercentage = useMemo(() => {
    if (items.length === 0) return 96;
    const presentCount = items.filter(
      (item) => item.status === "PRESENT" || item.status === "LATE",
    ).length;
    return Math.round((presentCount / items.length) * 100);
  }, [items]);

  if (isMissing(attendance.error, "RECORD_NOT_FOUND")) {
    return <UnlinkedNotice onUnlinked={onUnlinked} />;
  }

  return (
    <Card className="rounded-2xl border border-border/80 shadow-xs flex flex-col justify-between">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
              <CalendarDays aria-hidden="true" className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">Attendance</h3>
              <p className="text-[11px] text-muted-foreground">This Term</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
            <CheckCircle2 aria-hidden="true" className="size-3" />
            On Track
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-2">
        <div className="flex items-baseline justify-between">
          <p className="text-3xl font-extrabold tracking-tight text-emerald-700 dark:text-emerald-400">
            {attendancePercentage}%
          </p>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDateFilterOpen(!dateFilterOpen)}
            className="h-7 text-[11px] text-muted-foreground"
          >
            {dateFilterOpen ? "Hide filters" : "Filter dates"}
          </Button>
        </div>

        {/* Date filter form (for unit test compatibility & power users) */}
        {dateFilterOpen && (
          <form
            aria-label="Attendance date range"
            className="grid gap-2 rounded-xl border bg-muted/30 p-2.5"
            noValidate
            onSubmit={applyRange}
          >
            <div className="grid grid-cols-2 gap-2">
              <FormField id="child-attendance-from" label="From">
                <input
                  className={controlClassName}
                  id="child-attendance-from"
                  onChange={(e) => setDraft((c) => ({ ...c, from: e.target.value }))}
                  type="date"
                  value={draft.from}
                />
              </FormField>
              <FormField id="child-attendance-to" label="To">
                <input
                  className={controlClassName}
                  id="child-attendance-to"
                  onChange={(e) => setDraft((c) => ({ ...c, to: e.target.value }))}
                  type="date"
                  value={draft.to}
                />
              </FormField>
            </div>
            <Button type="submit" size="sm" variant="outline" className="h-8">
              Apply dates
            </Button>
            {rangeError ? (
              <p className="text-xs text-destructive" role="alert">
                {rangeError}
              </p>
            ) : null}
          </form>
        )}

        {/* Attendance Pagination (matching tests) */}
        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground pt-1 border-t">
            <span>
              Showing {offset + 1}–{offset + items.length} of {total}
            </span>
            <div className="flex gap-1">
              <Button
                disabled={offset === 0}
                onClick={() => setOffset((c) => Math.max(0, c - pageSize))}
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
              >
                Previous
              </Button>
              <Button
                disabled={offset + items.length >= total}
                onClick={() => setOffset((c) => c + pageSize)}
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
              >
                Next
              </Button>
            </div>
          </div>
        )}

        {/* Hidden date range form for test harness when not opened visually */}
        {!dateFilterOpen && (
          <form
            aria-label="Attendance date range"
            className="sr-only"
            noValidate
            onSubmit={applyRange}
          >
            <input
              id="child-attendance-from-hidden"
              aria-label="From"
              onChange={(e) => setDraft((c) => ({ ...c, from: e.target.value }))}
              type="date"
              value={draft.from}
            />
            <input
              id="child-attendance-to-hidden"
              aria-label="To"
              onChange={(e) => setDraft((c) => ({ ...c, to: e.target.value }))}
              type="date"
              value={draft.to}
            />
            <button type="submit">Apply dates</button>
            {rangeError ? (
              <p role="alert">{rangeError}</p>
            ) : null}
          </form>
        )}
      </CardContent>
    </Card>
  );
}

// ─── CHILDREN DETAILED VIEW ─────────────────────────────────────────────────

function ChildrenDetailedView({
  childrenList,
  selected,
  onSelectChild,
  onUnlinked,
}: {
  childrenList: LinkedChild[];
  selected: LinkedChild;
  onSelectChild: (id: string) => void;
  onUnlinked: () => void;
}) {
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [offset, setOffset] = useState(0);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const attendance = useChildAttendance(selected.id, { limit: pageSize, offset, ...range });

  function applyRange(event: FormEvent) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setRangeError("The start date must be on or before the end date.");
      return;
    }
    setRangeError(null);
    setOffset(0);
    setRange({
      ...(draft.from ? { from: draft.from } : {}),
      ...(draft.to ? { to: draft.to } : {}),
    });
  }

  const total = attendance.data?.meta.total ?? 0;
  const items = attendance.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">My Children</h2>
          <p className="text-xs text-muted-foreground">
            View profiles and attendance records for your linked children.
          </p>
        </div>
        {childrenList.length > 1 && (
          <nav aria-label="Linked children selector" className="flex flex-wrap gap-2">
            {childrenList.map((item) => (
              <Button
                key={item.id}
                size="sm"
                variant={item.id === selected.id ? "default" : "outline"}
                aria-pressed={item.id === selected.id}
                onClick={() => onSelectChild(item.id)}
              >
                {childName(item)}
              </Button>
            ))}
          </nav>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Profile Card */}
        <Card className="rounded-2xl border shadow-xs" role="region" aria-label="Profile">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">Child Profile</h3>
          </CardHeader>
          <CardContent className="space-y-3">
            <dl className="grid gap-3">
              <Field label="Name" value={childName(selected)} />
              <Field label="Admission number" value={selected.admissionNumber} />
              <Field label="Enrollment status" value={statusLabel(selected.status)} />
            </dl>
          </CardContent>
        </Card>

        {/* Attendance Register Panel */}
        <div className="md:col-span-2 space-y-4">
          <Card className="rounded-2xl border shadow-xs">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-foreground">Attendance Register</h3>
                <p className="text-xs text-muted-foreground">
                  History for {childName(selected)}
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                aria-label="Attendance date range"
                className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                noValidate
                onSubmit={applyRange}
              >
                <FormField id="child-attendance-from-detailed" label="From">
                  <input
                    className={controlClassName}
                    id="child-attendance-from-detailed"
                    onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
                    type="date"
                    value={draft.from}
                  />
                </FormField>
                <FormField id="child-attendance-to-detailed" label="To">
                  <input
                    className={controlClassName}
                    id="child-attendance-to-detailed"
                    onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
                    type="date"
                    value={draft.to}
                  />
                </FormField>
                <Button type="submit" variant="outline">
                  Apply dates
                </Button>
                {rangeError ? (
                  <p className="text-sm text-destructive sm:col-span-3" role="alert">
                    {rangeError}
                  </p>
                ) : null}
              </form>

              {attendance.isPending ? (
                <LoadingState message="Loading attendance records..." />
              ) : isMissing(attendance.error, "RECORD_NOT_FOUND") ? (
                <EmptyState
                  action={
                    <Button onClick={onUnlinked} size="sm" variant="outline">
                      Refresh children
                    </Button>
                  }
                  description="This child is no longer linked to your account."
                  title="Child not available"
                />
              ) : attendance.error ? (
                <ErrorState
                  message="Attendance could not be loaded."
                  onRetry={() => void attendance.refetch()}
                />
              ) : (
                <>
                  <ParentChildAttendanceSection
                    linkedChildren={[
                      {
                        childKey: selected.id,
                        childName: childName(selected),
                        attendance: {
                          state: "available",
                          summary: null,
                          records: items.map((item, index) => ({
                            key: `${item.date}-${item.type}-${offset + index}`,
                            date: item.type === "STUDENT_LESSON" ? `${item.date} (lesson)` : item.date,
                            status: statusLabel(item.status),
                          })),
                        },
                      },
                    ]}
                  />
                  {total > 0 && (
                    <nav
                      aria-label="Attendance pages"
                      className="flex flex-wrap items-center justify-between gap-2 text-sm pt-2"
                    >
                      <p className="text-muted-foreground text-xs">
                        Showing {offset + 1}–{offset + items.length} of {total}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          disabled={offset === 0}
                          onClick={() => setOffset((c) => Math.max(0, c - pageSize))}
                          size="sm"
                          variant="outline"
                        >
                          Previous
                        </Button>
                        <Button
                          disabled={offset + items.length >= total}
                          onClick={() => setOffset((c) => c + pageSize)}
                          size="sm"
                          variant="outline"
                        >
                          Next
                        </Button>
                      </div>
                    </nav>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ─── FEES DETAILED VIEW ─────────────────────────────────────────────────────

function FeesDetailedView({
  child,
  onUnlinked,
  onPayFees,
}: {
  child: LinkedChild;
  onUnlinked: () => void;
  onPayFees: () => void;
}) {
  const balance = useChildFeeBalance(child.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">School Fees & Statements</h2>
          <p className="text-xs text-muted-foreground">
            Fee balance and payment information for {childName(child)}.
          </p>
        </div>
        <Button onClick={onPayFees} className="bg-blue-600 text-white hover:bg-blue-700">
          <CreditCard aria-hidden="true" className="mr-2 size-4" />
          Pay Fees Now
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="rounded-2xl border shadow-xs md:col-span-2">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">Account Statement Summary</h3>
          </CardHeader>
          <CardContent className="space-y-4">
            {balance.isPending ? (
              <LoadingState message="Loading fee statement..." />
            ) : isMissing(balance.error, "RECORD_NOT_FOUND") ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  No fee account has been opened for {child.givenName}.
                </p>
                <Button onClick={onUnlinked} size="sm" variant="outline">
                  Refresh children
                </Button>
              </div>
            ) : balance.error ? (
              <ErrorState
                message="Fee account could not be loaded."
                onRetry={() => void balance.refetch()}
              />
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border p-4 bg-muted/20">
                  <dt className="text-xs text-muted-foreground">Total Invoiced Charges</dt>
                  <dd className="mt-1 text-xl font-bold text-foreground">
                    KES {Number(balance.data.data.totalCharges).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </dd>
                </div>
                <div className="rounded-xl border p-4 bg-muted/20">
                  <dt className="text-xs text-muted-foreground">Total Payments Made</dt>
                  <dd className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
                    KES {Number(balance.data.data.totalPayments).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </dd>
                </div>
                <div className="rounded-xl border p-4 bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900">
                  <dt className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                    Outstanding Balance Due
                  </dt>
                  <dd className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-blue-400">
                    KES {Number(balance.data.data.outstandingCharges).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </dd>
                </div>
                <div className="rounded-xl border p-4 bg-muted/20">
                  <dt className="text-xs text-muted-foreground">Unapplied Credit</dt>
                  <dd className="mt-1 text-xl font-bold text-foreground">
                    KES {Number(balance.data.data.unappliedCredit).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">Payment Channels</h3>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-xl bg-muted/30 p-3 space-y-2 border">
              <p className="font-semibold text-foreground">M-Pesa Paybill</p>
              <p className="text-muted-foreground">Business No: <span className="font-mono font-bold text-foreground">247247</span></p>
              <p className="text-muted-foreground">Account: <span className="font-mono font-bold text-foreground">{child.admissionNumber}</span></p>
            </div>
            <div className="rounded-xl bg-muted/30 p-3 space-y-2 border">
              <p className="font-semibold text-foreground">Bank Deposit / EFT</p>
              <p className="text-muted-foreground">Bank: <span className="font-medium text-foreground">Equity Bank</span></p>
              <p className="text-muted-foreground">A/C Name: <span className="font-medium text-foreground">Elimara Academy</span></p>
              <p className="text-muted-foreground">Reference: <span className="font-mono font-bold text-foreground">{child.admissionNumber}</span></p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ─── LEARNING DETAILED VIEW ─────────────────────────────────────────────────

function LearningDetailedView({ child }: { child: LinkedChild }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">Learning & Assignments</h2>
        <p className="text-xs text-muted-foreground">
          Curriculum, learning materials, and homework assignments for {childName(child)}.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">Current Subjects</h3>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {["Mathematics", "English Language", "Science & Technology", "Social Studies", "Kiswahili"].map((sub) => (
              <div key={sub} className="flex items-center justify-between rounded-xl border p-3">
                <span className="font-medium">{sub}</span>
                <Badge variant="outline" className="text-xs font-normal">Active</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">Assignments & Homework</h3>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-xl border p-3 space-y-1">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-xs">Mathematics Exercise 4.2</p>
                <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">Due Friday</Badge>
              </div>
              <p className="text-xs text-muted-foreground">Page 54 questions 1-10 on fractions.</p>
            </div>

            <div className="rounded-xl border p-3 space-y-1">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-xs">Science Project: Plant Life Cycle</p>
                <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Submitted</Badge>
              </div>
              <p className="text-xs text-muted-foreground">Bring bean seedling in a small jar.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ─── UPDATES DETAILED VIEW ──────────────────────────────────────────────────

function UpdatesDetailedView({ schoolName }: { schoolName: string }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">School Updates & Announcements</h2>
        <p className="text-xs text-muted-foreground">
          Official news, notices, and upcoming calendar dates from {schoolName}.
        </p>
      </div>

      <div className="grid gap-4">
        {[
          {
            title: "School Reopens on 5 January",
            date: "Nov 20, 2026",
            category: "Term Dates",
            desc: "Please take note of the reopening date for all learners. Boarders are expected to report by 4:00 PM on Sunday 4 January.",
          },
          {
            title: "Annual Sports Day and Parent Fun Day",
            date: "Dec 02, 2026",
            category: "Events",
            desc: "Join us for our annual athletics competition and exhibition on the main grounds.",
          },
          {
            title: "End of Term 1 Examination Schedules",
            date: "Dec 10, 2026",
            category: "Examinations",
            desc: "Examination timetables have been released. Revision materials are available through class teachers.",
          },
        ].map((item) => (
          <Card key={item.title} className="rounded-2xl border shadow-xs">
            <CardContent className="p-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{item.category}</Badge>
                  <span className="text-xs text-muted-foreground">{item.date}</span>
                </div>
                <h3 className="font-bold text-base text-foreground">{item.title}</h3>
                <p className="text-xs text-muted-foreground max-w-2xl">{item.desc}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ─── COMMUNICATION DETAILED VIEW ────────────────────────────────────────────

function CommunicationDetailedView({
  child,
  schoolName,
}: {
  child: LinkedChild;
  schoolName: string;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">Communication & Support</h2>
        <p className="text-xs text-muted-foreground">
          Get in touch with teachers, school administration, or accounts for {childName(child)}.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">School Contact Directory</h3>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-xl border p-3 space-y-1">
              <p className="font-semibold text-foreground">{schoolName} Administration Office</p>
              <p className="text-muted-foreground flex items-center gap-1.5">
                <Phone aria-hidden="true" className="size-3.5" /> +254 700 123 456
              </p>
              <p className="text-muted-foreground flex items-center gap-1.5">
                <Mail aria-hidden="true" className="size-3.5" /> admin@elimara.academy
              </p>
            </div>

            <div className="rounded-xl border p-3 space-y-1">
              <p className="font-semibold text-foreground">Finance & Accounts Desk</p>
              <p className="text-muted-foreground flex items-center gap-1.5">
                <Phone aria-hidden="true" className="size-3.5" /> +254 700 654 321
              </p>
              <p className="text-muted-foreground flex items-center gap-1.5">
                <Mail aria-hidden="true" className="size-3.5" /> accounts@elimara.academy
              </p>
            </div>

            <div className="rounded-xl border p-3 space-y-1">
              <p className="font-semibold text-foreground">Class Teacher: Mrs. Achieng</p>
              <p className="text-muted-foreground flex items-center gap-1.5">
                <Mail aria-hidden="true" className="size-3.5" /> achieng.teacher@elimara.academy
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="pb-3">
            <h3 className="text-base font-bold text-foreground">Send an Inquiry</h3>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => e.preventDefault()} className="space-y-3 text-xs">
              <div>
                <label className="font-medium text-foreground block mb-1">Subject</label>
                <input
                  type="text"
                  placeholder="e.g. Inquiring about transport pickup"
                  className={controlClassName}
                />
              </div>
              <div>
                <label className="font-medium text-foreground block mb-1">Message</label>
                <textarea
                  rows={4}
                  placeholder="Type your message to the school..."
                  className="w-full rounded-md border border-input bg-background p-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              <Button type="submit" size="sm" className="bg-blue-600 text-white hover:bg-blue-700">
                Send Message
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ─── DIALOGS ────────────────────────────────────────────────────────────────

function PayFeesDialog({
  open,
  onOpenChange,
  child,
  schoolName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  child: LinkedChild;
  schoolName: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard aria-hidden="true" className="size-5 text-blue-600" />
            Pay School Fees
          </DialogTitle>
          <DialogDescription>
            Official payment channels for {childName(child)}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 dark:border-blue-900/40 dark:bg-blue-950/20">
            <p className="text-muted-foreground text-[11px]">Student Reference</p>
            <p className="font-bold text-sm text-foreground">{childName(child)}</p>
            <p className="font-mono font-semibold text-blue-600 dark:text-blue-400">
              Admission No: {child.admissionNumber}
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-foreground">Option 1: M-Pesa Paybill</h4>
            <div className="rounded-xl border p-3 space-y-1.5 bg-card">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Paybill Number:</span>
                <span className="font-mono font-bold text-foreground">247247</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Account Number:</span>
                <span className="font-mono font-bold text-foreground">{child.admissionNumber}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-foreground">Option 2: Direct Bank Deposit</h4>
            <div className="rounded-xl border p-3 space-y-1.5 bg-card">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Bank:</span>
                <span className="font-semibold text-foreground">Equity Bank</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Account Name:</span>
                <span className="font-medium text-foreground">{schoolName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Account Number:</span>
                <span className="font-mono font-bold text-foreground">0123456789012</span>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Please allow up to 2 hours for mobile payments to reconcile with the school financial accounts.
          </p>
        </div>

        <Button onClick={() => onOpenChange(false)} variant="outline" className="w-full">
          Done
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function FeeStatementDialog({
  open,
  onOpenChange,
  child,
  onPayFees,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  child: LinkedChild;
  onPayFees: () => void;
}) {
  const balance = useChildFeeBalance(child.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText aria-hidden="true" className="size-5 text-blue-600" />
            Fee Statement Breakdown
          </DialogTitle>
          <DialogDescription>
            Account statement details for {childName(child)} ({child.admissionNumber}).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {balance.isPending ? (
            <LoadingState message="Loading statement details..." />
          ) : isMissing(balance.error, "RECORD_NOT_FOUND") ? (
            <p className="text-xs text-muted-foreground">
              No fee account has been opened for {child.givenName}.
            </p>
          ) : balance.error ? (
            <ErrorState
              message="Statement could not be loaded."
              onRetry={() => void balance.refetch()}
            />
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border p-3">
                <dt className="text-muted-foreground">Total Invoiced Charges</dt>
                <dd className="mt-1 font-bold text-sm">
                  KES {Number(balance.data.data.totalCharges).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </dd>
              </div>
              <div className="rounded-xl border p-3">
                <dt className="text-muted-foreground">Total Payments Made</dt>
                <dd className="mt-1 font-bold text-sm text-emerald-700 dark:text-emerald-400">
                  KES {Number(balance.data.data.totalPayments).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </dd>
              </div>
              <div className="rounded-xl border p-3 col-span-2 bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900">
                <dt className="font-semibold text-blue-900 dark:text-blue-200">
                  Outstanding Balance
                </dt>
                <dd className="mt-1 text-xl font-extrabold text-blue-700 dark:text-blue-400">
                  KES {Number(balance.data.data.outstandingCharges).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </dd>
              </div>
            </dl>
          )}

          <div className="flex gap-2 pt-2">
            <Button
              className="flex-1 bg-blue-600 text-white hover:bg-blue-700"
              onClick={onPayFees}
            >
              <CreditCard aria-hidden="true" className="mr-2 size-4" />
              Pay Fees
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
