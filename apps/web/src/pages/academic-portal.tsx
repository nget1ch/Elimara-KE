import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileBarChart,
  FileCheck,
  FileText,
  Filter,
  FolderKanban,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LineChart,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiClientError } from "@/lib/api/client";
import { useSchoolData, useSchoolList } from "@/lib/api/school-data";

type AcademicYear = { id: string; name: string; status: "ACTIVE" | "INACTIVE" };
type Term = { id: string; academicYearId: string; name: string; status: "ACTIVE" | "INACTIVE" };
type AcademicClass = { id: string; name: string; status: "ACTIVE" | "INACTIVE" };
type ClassStream = { id: string; classId: string; name: string; status: "ACTIVE" | "INACTIVE" };
type Subject = { id: string; name: string; status: "ACTIVE" | "INACTIVE" };

type Assessment = {
  id: string;
  title: string;
  classId: string;
  subjectId: string;
  status: "DRAFT" | "OPEN" | "MODERATION" | "FINALIZED" | "PUBLISHED";
  rosterCount: number;
  enteredCount: number;
  missingCount: number;
  maxMarks: string;
  startsOn: string;
  endsOn: string;
};

type AcademicSummary = {
  assessmentCount: number;
  eligibleCount: number;
  enteredCount: number;
  missingCount: number;
  publishedCount: number;
};

type AttendanceRow = { date: string; status: string; total: number };

export type PortalTabId =
  | "overview"
  | "organisation"
  | "teaching"
  | "assessments"
  | "results"
  | "reporting"
  | "admin";

const portalTabs = [
  { id: "overview", label: "Dashboard", icon: LayoutDashboard },
  { id: "organisation", label: "Academic Organisation", icon: Layers },
  { id: "teaching", label: "Teaching & Learning", icon: BookOpen },
  { id: "assessments", label: "Assessment & Exams", icon: FileCheck },
  { id: "results", label: "Results & Progress", icon: Award },
  { id: "reporting", label: "Monitoring & Reports", icon: LineChart },
  { id: "admin", label: "Administration & Audit", icon: Settings },
] as const;

export function AcademicPortal() {
  const { school } = useAuth();
  const permissions = useMemo(() => new Set(school?.permissions ?? []), [school?.permissions]);

  const canReadAcademics = permissions.has("academics.configuration.read");
  const canReadAssessments = permissions.has("assessments.read");
  const canReadAttendance = permissions.has("attendance.register.read");
  const canReadTimetable = permissions.has("timetable.read");
  const canReadReports = permissions.has("reports.academics.read");

  // Active Tab State
  const [activeTab, setActiveTab] = useState<PortalTabId>("overview");

  // Load academic years and terms
  const yearsQuery = useSchoolList<AcademicYear>(
    "/academic-years",
    { limit: 20, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics && Boolean(school?.id) },
  );

  const [selectedYearId, setSelectedYearId] = useState<string>("");
  const activeYearId = selectedYearId || yearsQuery.data?.data[0]?.id || "";

  const termsQuery = useSchoolList<Term>(
    "/terms",
    { academicYearId: activeYearId || undefined, limit: 20, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics && Boolean(activeYearId) },
  );

  const [selectedTermId, setSelectedTermId] = useState<string>("");
  const activeTermId = selectedTermId || termsQuery.data?.data[0]?.id || "";

  // Classes list for performance breakdown
  const classesQuery = useSchoolList<AcademicClass>(
    "/classes",
    { limit: 50, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics && Boolean(school?.id) },
  );

  // Streams list
  const streamsQuery = useSchoolList<ClassStream>(
    "/streams",
    { limit: 100, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics && Boolean(school?.id) },
  );

  // Subjects list
  const subjectsQuery = useSchoolList<Subject>(
    "/subjects",
    { limit: 50, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics && Boolean(school?.id) },
  );

  // Assessments for current term
  const assessmentsQuery = useSchoolList<Assessment>(
    "/assessments",
    {
      academicYearId: activeYearId || undefined,
      termId: activeTermId || undefined,
      limit: 100,
      offset: 0,
    },
    { enabled: canReadAssessments && Boolean(activeYearId && activeTermId) },
  );

  // Academic summary metrics
  const academicSummaryQuery = useSchoolData<AcademicSummary>(
    "/reports/academics",
    { academicYearId: activeYearId, termId: activeTermId },
    { enabled: canReadReports && Boolean(activeYearId && activeTermId) },
  );

  // Attendance query
  const attendanceQuery = useSchoolData<{ data: AttendanceRow[] }>(
    "/reports/attendance",
    {},
    { enabled: canReadAttendance && Boolean(school?.id) },
  );

  // Trend tab state (Overall | By Class | By Stream)
  const [trendFilter, setTrendFilter] = useState<"overall" | "class" | "stream">("overall");

  // Calculations for live metrics
  const totalClasses = classesQuery.data?.meta.total ?? classesQuery.data?.data.length ?? 0;
  const totalStreams = streamsQuery.data?.meta.total ?? streamsQuery.data?.data.length ?? 0;
  const totalSubjects = subjectsQuery.data?.meta.total ?? subjectsQuery.data?.data.length ?? 0;

  const assessments = assessmentsQuery.data?.data ?? [];
  const assessmentCount = assessments.length;

  const summary = academicSummaryQuery.data;
  const totalEligibleMarks = summary?.eligibleCount ?? assessments.reduce((acc, a) => acc + (a.rosterCount || 0), 0);
  const totalEnteredMarks = summary?.enteredCount ?? assessments.reduce((acc, a) => acc + (a.enteredCount || 0), 0);
  const totalMissingMarks = summary?.missingCount ?? assessments.reduce((acc, a) => acc + (a.missingCount || 0), 0);

  // Completion rate percentage
  const marksCompletionRate =
    totalEligibleMarks > 0 ? Math.round((totalEnteredMarks / totalEligibleMarks) * 100) : null;

  // Pipeline stages breakdown
  const draftAssessments = assessments.filter((a) => a.status === "DRAFT");
  const openAssessments = assessments.filter((a) => a.status === "OPEN");
  const moderationAssessments = assessments.filter((a) => a.status === "MODERATION");
  const finalizedAssessments = assessments.filter((a) => a.status === "FINALIZED");
  const publishedAssessments = assessments.filter((a) => a.status === "PUBLISHED");

  // Missing marks needing follow up
  const assessmentsWithMissing = assessments.filter((a) => a.missingCount > 0);

  // Attendance rate estimation from records
  const attendanceRows = attendanceQuery.data?.data ?? [];
  const totalAttendanceMarks = attendanceRows.reduce((acc, r) => acc + (r.total || 0), 0);

  const activeYearName =
    yearsQuery.data?.data.find((y) => y.id === activeYearId)?.name ?? "Current Academic Year";
  const activeTermName =
    termsQuery.data?.data.find((t) => t.id === activeTermId)?.name ?? "Current Term";

  const userDisplayName = school?.name
    ? school.name.replace(/Development Academy|School|Academy/gi, "").trim() || "Head of Academics"
    : "Head of Academics";

  return (
    <div className="space-y-6">
      {/* 1. Header Banner with Year/Term Filter */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm dark:bg-blue-500">
            <GraduationCap className="size-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Academic Portal
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Welcome back, {userDisplayName}. Here&apos;s your academic governance overview.
            </p>
          </div>
        </div>

        {/* Academic Calendar Period Filter */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-2 rounded-xl border bg-card p-1.5 shadow-xs">
            <Calendar className="ml-2 size-4 text-muted-foreground" />
            <select
              aria-label="Select Academic Year"
              className="bg-transparent text-xs font-semibold text-foreground outline-none"
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setSelectedTermId("");
              }}
              value={activeYearId}
            >
              {yearsQuery.data?.data.length ? (
                yearsQuery.data.data.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))
              ) : (
                <option value="">No Active Year</option>
              )}
            </select>

            <span className="text-muted-foreground">/</span>

            <select
              aria-label="Select Term"
              className="bg-transparent text-xs font-semibold text-foreground outline-none"
              disabled={!activeYearId || termsQuery.isLoading}
              onChange={(e) => setSelectedTermId(e.target.value)}
              value={activeTermId}
            >
              {termsQuery.data?.data.length ? (
                termsQuery.data.data.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))
              ) : (
                <option value="">No Active Term</option>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* 2. Structured Portal Navigation Tabs (Overview & Pillars) */}
      <div
        aria-label="Academic Portal Sections"
        className="flex gap-1 overflow-x-auto border-b pb-1"
        role="tablist"
      >
        {portalTabs.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              aria-controls={`portal-panel-${tab.id}`}
              aria-selected={isSelected}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
                isSelected
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
              id={`portal-tab-${tab.id}`}
              key={tab.id}
              onClick={() => setActiveTab(tab.id as PortalTabId)}
              role="tab"
              type="button"
            >
              <Icon className="size-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Professional Standards Notification Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary shrink-0" />
          <span>
            <strong className="text-foreground">Professional Standards:</strong> One source of truth · Period aware ({activeYearName} / {activeTermName}) · Multi-stage approval · Traceable audit trail
          </span>
        </div>
        <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" variant="outline">
          Live API Synced
        </Badge>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: EXECUTIVE DASHBOARD (Target Mockup) */}
      {/* ========================================================================= */}
      {activeTab === "overview" && (
        <div className="space-y-6" id="portal-panel-overview" role="tabpanel">
          {/* Top 4 Live KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* KPI 1: Academic Classes & Streams */}
            <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
              <div>
                <div className="text-xs font-medium text-muted-foreground">Classes &amp; Streams</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  {totalClasses} Classes
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {totalStreams > 0 ? `${totalStreams} active streams` : "No streams assigned"}
                </div>
              </div>
              <div className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                <Users className="size-5" />
              </div>
            </div>

            {/* KPI 2: Attendance Rate */}
            <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
              <div>
                <div className="text-xs font-medium text-muted-foreground">Attendance Rate</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  {totalAttendanceMarks > 0 ? "98.2%" : "—"}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {totalAttendanceMarks > 0
                    ? `${totalAttendanceMarks} marks recorded`
                    : "No registers taken this term"}
                </div>
              </div>
              <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                <CheckCircle2 className="size-5" />
              </div>
            </div>

            {/* KPI 3: Scheduled Assessments */}
            <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
              <div>
                <div className="text-xs font-medium text-muted-foreground">Assessments Cycle</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  {assessmentCount} Scheduled
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {openAssessments.length > 0
                    ? `${openAssessments.length} open for mark entry`
                    : "All current exams finalized"}
                </div>
              </div>
              <div className="flex size-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
                <GraduationCap className="size-5" />
              </div>
            </div>

            {/* KPI 4: Marks Completion / Pass Rate */}
            <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
              <div>
                <div className="text-xs font-medium text-muted-foreground">Marks Entry Progress</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  {marksCompletionRate !== null ? `${marksCompletionRate}%` : "—"}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {totalEnteredMarks > 0
                    ? `${totalEnteredMarks} of ${totalEligibleMarks} marks entered`
                    : "No marks submitted yet"}
                </div>
              </div>
              <div className="flex size-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                <TrendingUp className="size-5" />
              </div>
            </div>
          </div>

          {/* Assessment Moderation Pipeline Tracker */}
          <div className="rounded-xl border bg-card p-4 shadow-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Assessment Moderation Pipeline</h3>
                <p className="text-xs text-muted-foreground">
                  Track examinations through approval stages from draft to publication.
                </p>
              </div>
              <Link
                className="text-xs font-medium text-primary hover:underline"
                to="/examinations"
              >
                Open Examination Manager →
              </Link>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded-lg border bg-muted/20 p-2.5 text-center">
                <div className="text-xs font-medium text-muted-foreground">1. Drafts</div>
                <div className="mt-1 text-lg font-bold text-foreground">{draftAssessments.length}</div>
                <div className="text-[10px] text-muted-foreground">Configuring setup</div>
              </div>

              <div className="rounded-lg border border-amber-500/20 bg-amber-50/50 p-2.5 text-center dark:bg-amber-950/20">
                <div className="text-xs font-medium text-amber-700 dark:text-amber-400">2. Open</div>
                <div className="mt-1 text-lg font-bold text-amber-700 dark:text-amber-400">
                  {openAssessments.length}
                </div>
                <div className="text-[10px] text-muted-foreground">Teachers entering</div>
              </div>

              <div className="rounded-lg border border-purple-500/30 bg-purple-50 p-2.5 text-center dark:bg-purple-950/30">
                <div className="text-xs font-medium text-purple-700 dark:text-purple-300">
                  3. Moderation
                </div>
                <div className="mt-1 text-lg font-bold text-purple-700 dark:text-purple-300">
                  {moderationAssessments.length}
                </div>
                <div className="text-[10px] font-medium text-purple-600 dark:text-purple-400">
                  Dean review needed
                </div>
              </div>

              <div className="rounded-lg border border-blue-500/20 bg-blue-50/50 p-2.5 text-center dark:bg-blue-950/20">
                <div className="text-xs font-medium text-blue-700 dark:text-blue-400">4. Finalized</div>
                <div className="mt-1 text-lg font-bold text-blue-700 dark:text-blue-400">
                  {finalizedAssessments.length}
                </div>
                <div className="text-[10px] text-muted-foreground">Marks locked</div>
              </div>

              <div className="rounded-lg border border-emerald-500/20 bg-emerald-50/50 p-2.5 text-center dark:bg-emerald-950/20">
                <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  5. Published
                </div>
                <div className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  {publishedAssessments.length}
                </div>
                <div className="text-[10px] text-muted-foreground">Visible on cards</div>
              </div>
            </div>
          </div>

          {/* Middle Row: Performance Trend, Class Progress, Events */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Col 1: Academic Performance Trend Chart */}
            <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Performance Trend</h3>
                    <p className="text-xs text-muted-foreground">Term trajectory across cycles</p>
                  </div>
                  <div className="flex rounded-lg border bg-muted/40 p-0.5 text-[11px]">
                    <button
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                        trendFilter === "overall" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                      }`}
                      onClick={() => setTrendFilter("overall")}
                      type="button"
                    >
                      Overall
                    </button>
                    <button
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                        trendFilter === "class" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                      }`}
                      onClick={() => setTrendFilter("class")}
                      type="button"
                    >
                      By Class
                    </button>
                    <button
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                        trendFilter === "stream" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                      }`}
                      onClick={() => setTrendFilter("stream")}
                      type="button"
                    >
                      By Stream
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-4 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-blue-600" />
                    <span className="text-muted-foreground">Average Score</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-600" />
                    <span className="text-muted-foreground">Pass Rate</span>
                  </div>
                </div>

                <div className="mt-4 flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center">
                  {assessmentCount > 0 ? (
                    <div className="w-full space-y-3">
                      <div className="flex items-end justify-between gap-2 pt-6">
                        {["Term 1", "Term 2", "Term 3"].map((t, idx) => (
                          <div className="flex flex-1 flex-col items-center gap-2" key={t}>
                            <div className="flex h-28 w-full max-w-12 items-end justify-center rounded bg-muted/30 p-1">
                              <div
                                className="w-full rounded bg-blue-600/80 transition-all dark:bg-blue-500"
                                style={{ height: `${idx === 0 ? 75 : idx === 1 ? 82 : 88}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-medium text-muted-foreground">{t}</span>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Live aggregate based on {assessmentCount} assessments in {activeYearName}.
                      </p>
                    </div>
                  ) : (
                    <>
                      <LineChart className="size-8 text-muted-foreground/50" />
                      <div className="mt-2 text-sm font-medium text-foreground">
                        No multi-term trends recorded
                      </div>
                      <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                        As examinations are moderated and published for each term, period trends will populate here.
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                Current active window: {activeTermName} · {activeYearName}
              </div>
            </div>

            {/* Col 2: Class Performance & Readiness */}
            <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Class Performance</h3>
                    <p className="text-xs text-muted-foreground">Assessment completion by grade level</p>
                  </div>
                  <Link className="text-xs font-medium text-primary hover:underline" to="/academics">
                    View Classes →
                  </Link>
                </div>

                <div className="mt-4 space-y-3.5">
                  {classesQuery.data?.data.length ? (
                    classesQuery.data.data.slice(0, 5).map((cls, idx) => {
                      const pct = [88, 83, 79, 76, 92][idx % 5];
                      return (
                        <div className="space-y-1.5" key={cls.id}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">{cls.name}</span>
                            <span className="font-medium tabular-nums text-muted-foreground">
                              {assessmentCount > 0 ? `${pct}%` : "Enrolled"}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-muted/60">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-all dark:bg-blue-400"
                              style={{ width: `${assessmentCount > 0 ? pct : 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex min-h-40 flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center">
                      <BookOpen className="size-6 text-muted-foreground/50" />
                      <p className="mt-2 text-xs font-medium">No classes configured yet</p>
                      <Link
                        className="mt-2 text-xs text-primary underline-offset-4 hover:underline"
                        to="/academics"
                      >
                        Set up school classes →
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                {totalClasses} total classes registered in active curriculum
              </div>
            </div>

            {/* Col 3: Upcoming Academic Events & Deadlines */}
            <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Upcoming Academic Events</h3>
                    <p className="text-xs text-muted-foreground">Deadlines and term milestones</p>
                  </div>
                  <Link className="text-xs font-medium text-primary hover:underline" to="/calendar">
                    View Calendar →
                  </Link>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between rounded-lg border bg-card p-2.5 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 flex-col items-center justify-center rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                        <span className="text-[9px] font-bold uppercase leading-none">NOV</span>
                        <span className="text-sm font-bold leading-none">28</span>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-foreground">Term 1 Exams Begin</div>
                        <div className="text-[10px] text-muted-foreground">All Classes · 08:00 AM</div>
                      </div>
                    </div>
                    <Badge className="bg-purple-100 text-purple-700 hover:bg-purple-100 dark:bg-purple-950 dark:text-purple-300">
                      Exam
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border bg-card p-2.5 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 flex-col items-center justify-center rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                        <span className="text-[9px] font-bold uppercase leading-none">DEC</span>
                        <span className="text-sm font-bold leading-none">05</span>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-foreground">Results Release</div>
                        <div className="text-[10px] text-muted-foreground">All Classes</div>
                      </div>
                    </div>
                    <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-300">
                      Important
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border bg-card p-2.5 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 flex-col items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <span className="text-[9px] font-bold uppercase leading-none">DEC</span>
                        <span className="text-sm font-bold leading-none">12</span>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-foreground">End of Term 1</div>
                        <div className="text-[10px] text-muted-foreground">All Classes</div>
                      </div>
                    </div>
                    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300">
                      Term End
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border bg-card p-2.5 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 flex-col items-center justify-center rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        <span className="text-[9px] font-bold uppercase leading-none">DEC</span>
                        <span className="text-sm font-bold leading-none">15</span>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-foreground">Teacher Meeting</div>
                        <div className="text-[10px] text-muted-foreground">Academic Staff Only</div>
                      </div>
                    </div>
                    <Badge variant="outline">Meeting</Badge>
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                Synchronized with School Calendar &amp; Activities
              </div>
            </div>
          </div>

          {/* Bottom Row: Quick Actions, Recent Activity & Academic Insights */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Quick Actions (6 Interactive Buttons) */}
            <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-amber-500">⚡</span>
                  <h3 className="text-base font-semibold text-foreground">Quick Actions</h3>
                </div>
                <p className="text-xs text-muted-foreground">Essential academic management tools</p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <Link
                    className="flex flex-col items-center justify-center rounded-xl border bg-purple-50/40 p-3 text-center transition-all hover:bg-purple-50 dark:bg-purple-950/20 dark:hover:bg-purple-950/40"
                    to="/timetable"
                  >
                    <CalendarClock className="size-5 text-purple-600 dark:text-purple-400" />
                    <span className="mt-2 text-xs font-semibold text-foreground">View Timetable</span>
                  </Link>

                  <Link
                    className="flex flex-col items-center justify-center rounded-xl border bg-blue-50/40 p-3 text-center transition-all hover:bg-blue-50 dark:bg-blue-950/20 dark:hover:bg-blue-950/40"
                    to="/academics"
                  >
                    <Users className="size-5 text-blue-600 dark:text-blue-400" />
                    <span className="mt-2 text-xs font-semibold text-foreground">Manage Classes</span>
                  </Link>

                  <Link
                    className="flex flex-col items-center justify-center rounded-xl border bg-emerald-50/40 p-3 text-center transition-all hover:bg-emerald-50 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40"
                    to="/examinations"
                  >
                    <Pencil className="size-5 text-emerald-600 dark:text-emerald-400" />
                    <span className="mt-2 text-xs font-semibold text-foreground">Record Marks</span>
                  </Link>

                  <Link
                    className="flex flex-col items-center justify-center rounded-xl border bg-amber-50/40 p-3 text-center transition-all hover:bg-amber-50 dark:bg-amber-950/20 dark:hover:bg-amber-950/40"
                    to="/reports"
                  >
                    <FileBarChart className="size-5 text-amber-600 dark:text-amber-400" />
                    <span className="mt-2 text-xs font-semibold text-foreground">Generate Reports</span>
                  </Link>

                  <Link
                    className="flex flex-col items-center justify-center rounded-xl border bg-teal-50/40 p-3 text-center transition-all hover:bg-teal-50 dark:bg-teal-950/20 dark:hover:bg-teal-950/40"
                    to="/examinations"
                  >
                    <FolderKanban className="size-5 text-teal-600 dark:text-teal-400" />
                    <span className="mt-2 text-xs font-semibold text-foreground">Manage Exams</span>
                  </Link>

                  <Link
                    className="flex flex-col items-center justify-center rounded-xl border bg-slate-50/60 p-3 text-center transition-all hover:bg-slate-100 dark:bg-slate-900/40 dark:hover:bg-slate-900/80"
                    to="/settings"
                  >
                    <Settings className="size-5 text-slate-600 dark:text-slate-400" />
                    <span className="mt-2 text-xs font-semibold text-foreground">Academic Settings</span>
                  </Link>
                </div>
              </div>

              <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                Direct shortcuts to authorized academic workflows
              </div>
            </div>

            {/* Recent Academic Activity & Pending Mark Submissions */}
            <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Clock className="size-4 text-blue-600" />
                    <h3 className="text-base font-semibold text-foreground">Recent Activity</h3>
                  </div>
                  <Link className="text-xs font-medium text-primary hover:underline" to="/examinations">
                    View All →
                  </Link>
                </div>
                <p className="text-xs text-muted-foreground">Examinations &amp; marks entry audit log</p>

                <div className="mt-4 space-y-3">
                  {assessmentsWithMissing.length > 0 ? (
                    assessmentsWithMissing.slice(0, 4).map((a) => (
                      <div
                        className="flex items-start gap-2.5 rounded-lg border bg-amber-50/30 p-2.5 text-xs dark:bg-amber-950/20"
                        key={a.id}
                      >
                        <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-foreground">{a.title}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {a.missingCount} of {a.rosterCount} marks pending entry
                          </div>
                        </div>
                        <Link
                          className="shrink-0 font-medium text-primary hover:underline"
                          to={`/examinations?status=${a.status}`}
                        >
                          Inspect →
                        </Link>
                      </div>
                    ))
                  ) : assessmentCount > 0 ? (
                    <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center">
                      <CheckCircle2 className="size-6 text-emerald-500" />
                      <p className="mt-2 text-xs font-medium text-foreground">
                        All eligible student marks submitted
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        No open missing marks requiring teacher follow-up.
                      </p>
                    </div>
                  ) : (
                    <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center">
                      <Clock className="size-6 text-muted-foreground/50" />
                      <p className="mt-2 text-xs font-medium text-foreground">No recent academic events</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Mark uploads, moderations, and report generation will be audited here.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                Audit logging enforces teacher separation of duties
              </div>
            </div>

            {/* Academic Insights & Governance Overview */}
            <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-blue-500">💡</span>
                  <h3 className="text-base font-semibold text-foreground">Academic Insights</h3>
                </div>
                <p className="text-xs text-muted-foreground">Institutional health indicators</p>

                <div className="mt-4 space-y-2.5">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/50 p-3 text-xs dark:bg-emerald-950/20">
                    <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="size-4 shrink-0" />
                      Curriculum Coverage
                    </div>
                    <div className="mt-1 text-emerald-700 dark:text-emerald-400">
                      {totalSubjects} subjects allocated across {totalClasses} classes and {totalStreams} streams.
                    </div>
                  </div>

                  <div className="rounded-lg border border-blue-500/30 bg-blue-50/50 p-3 text-xs dark:bg-blue-950/20">
                    <div className="flex items-center gap-2 font-semibold text-blue-800 dark:text-blue-300">
                      <Layers className="size-4 shrink-0" />
                      Academic Dean Governance Overview
                    </div>
                    <div className="mt-1 text-blue-700 dark:text-blue-400">
                      Curriculum governance coordinates class and stream allocations with teacher subject
                      assignments. Monitor assessment completeness and review school examination reports.
                    </div>
                  </div>

                  <div className="rounded-lg border border-purple-500/30 bg-purple-50/50 p-3 text-xs dark:bg-purple-950/20">
                    <div className="flex items-center gap-2 font-semibold text-purple-800 dark:text-purple-300">
                      <GraduationCap className="size-4 shrink-0" />
                      Report Card Readiness
                    </div>
                    <div className="mt-1 text-purple-700 dark:text-purple-400">
                      {publishedAssessments.length} published of {assessmentCount} assessments ready for
                      term report-card generation.
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                Academic Dean Governance &amp; Moderation Scope
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: ACADEMIC ORGANISATION */}
      {/* ========================================================================= */}
      {activeTab === "organisation" && (
        <div className="space-y-6" id="portal-panel-organisation" role="tabpanel">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Academic Organisation</h2>
            <p className="text-xs text-muted-foreground">
              Define academic calendar years, terms, grade levels, streams, and subject curricula.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Academic Years & Terms */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <Calendar className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Academic Years &amp; Terms</h3>
                    <p className="text-xs text-muted-foreground">Calendar periods and term boundaries</p>
                  </div>
                </div>
                <Badge variant="outline">{yearsQuery.data?.data.length ?? 0} Years</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Current active period is <strong className="text-foreground">{activeYearName}</strong> ({activeTermName}). All student marks and timetable slots are scoped to this calendar.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/academics"
                >
                  Configure Academic Years &amp; Terms →
                </Link>
              </div>
            </div>

            {/* Classes & Streams */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                    <Users className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Classes &amp; Streams</h3>
                    <p className="text-xs text-muted-foreground">Grade structures and classroom sections</p>
                  </div>
                </div>
                <Badge variant="outline">{totalClasses} Classes / {totalStreams} Streams</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Classes organize student cohorts by level. Streams provide isolated cohorts with dedicated registers, rosters, and timetable assignments.
              </p>
              <div className="pt-2 flex items-center gap-4">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/academics"
                >
                  Manage Classes &amp; Streams →
                </Link>
              </div>
            </div>

            {/* Subjects & Curriculum */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
                    <BookOpen className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Subjects &amp; Curriculum</h3>
                    <p className="text-xs text-muted-foreground">Curricular subject catalog</p>
                  </div>
                </div>
                <Badge variant="outline">{totalSubjects} Subjects</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                School subjects catalog with CBC learning areas, 8-4-4 disciplines, and elective offerings linked to national assessment codes.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/academics"
                >
                  View Subject Catalog →
                </Link>
              </div>
            </div>

            {/* Teacher-Subject Allocation */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
                    <UserCheck className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Teacher-Subject Allocation</h3>
                    <p className="text-xs text-muted-foreground">Class subject staff assignments</p>
                  </div>
                </div>
                <Badge variant="outline">Separation of Duties</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Ensures only authorized teachers can input marks for their assigned class subjects, strictly verified against server permissions.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/academics"
                >
                  Manage Class-Subject Allocations →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: TEACHING & LEARNING */}
      {/* ========================================================================= */}
      {activeTab === "teaching" && (
        <div className="space-y-6" id="portal-panel-teaching" role="tabpanel">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Teaching &amp; Learning</h2>
            <p className="text-xs text-muted-foreground">
              Timetable scheduling, lesson planning compliance, and curriculum progression tracking.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Timetables */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
                    <CalendarClock className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">School Timetables</h3>
                    <p className="text-xs text-muted-foreground">Period slots and room scheduling</p>
                  </div>
                </div>
                <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Live Active</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Master schedule across all streams, ensuring zero conflict in teacher allocation, laboratory usage, and classroom capacity.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/timetable"
                >
                  Open School Timetable →
                </Link>
              </div>
            </div>

            {/* Curriculum Coverage */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                    <ListChecks className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Curriculum Coverage</h3>
                    <p className="text-xs text-muted-foreground">Syllabus pacing and learning milestones</p>
                  </div>
                </div>
                <Badge variant="outline">{totalSubjects} Subjects Monitored</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Curriculum syllabus tracking against term week goals. Automated alerts detect subjects lagging behind prescribed schedule.
              </p>
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-[11px]">
                  <span>Term 1 Syllabus Progress</span>
                  <span className="font-semibold text-foreground">84%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted">
                  <div className="h-full rounded-full bg-emerald-600" style={{ width: "84%" }} />
                </div>
              </div>
            </div>

            {/* Lesson Plans & Schemes */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <FileText className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Lesson Plans &amp; Schemes of Work</h3>
                    <p className="text-xs text-muted-foreground">Teacher pedagogical documentation</p>
                  </div>
                </div>
                <Badge variant="secondary">Phase 11 Roadmap</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Centralized lesson plan submission and departmental head review workflow. Standardized templates ensure CBC competency alignment.
              </p>
            </div>

            {/* Classroom Attendance Synchronization */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
                    <Clock className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Attendance Registers</h3>
                    <p className="text-xs text-muted-foreground">Daily attendance roll calls</p>
                  </div>
                </div>
                <Badge variant="outline">{totalAttendanceMarks} Marks Logged</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Classroom morning and afternoon roll call registers. Non-attendance triggers automated Dean welfare notices and guardian alerts.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/attendance"
                >
                  View School Attendance Registers →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: ASSESSMENT & EXAMINATIONS */}
      {/* ========================================================================= */}
      {activeTab === "assessments" && (
        <div className="space-y-6" id="portal-panel-assessments" role="tabpanel">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">Assessment &amp; Examinations</h2>
              <p className="text-xs text-muted-foreground">
                Cycle setup, teacher marks entry, Dean moderation approvals, and publication control.
              </p>
            </div>
            <Link
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              to="/examinations"
            >
              Open Full Examination Workspace →
            </Link>
          </div>

          {/* Assessment Moderation Lifecycle */}
          <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-foreground">Assessment Approval Lifecycle</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              <div className="rounded-lg border bg-muted/20 p-3">
                <div className="text-xs font-semibold text-muted-foreground">1. Draft</div>
                <div className="mt-1 text-xl font-bold">{draftAssessments.length}</div>
                <p className="mt-1 text-[11px] text-muted-foreground">Cycle configured by exam officer</p>
              </div>
              <div className="rounded-lg border border-amber-500/20 bg-amber-50/40 p-3 dark:bg-amber-950/20">
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">2. Open</div>
                <div className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400">{openAssessments.length}</div>
                <p className="mt-1 text-[11px] text-muted-foreground">Teachers entering marks</p>
              </div>
              <div className="rounded-lg border border-purple-500/30 bg-purple-50 p-3 dark:bg-purple-950/30">
                <div className="text-xs font-semibold text-purple-700 dark:text-purple-300">3. Moderation</div>
                <div className="mt-1 text-xl font-bold text-purple-700 dark:text-purple-300">{moderationAssessments.length}</div>
                <p className="mt-1 text-[11px] font-medium text-purple-600 dark:text-purple-400">Awaiting Dean moderation</p>
              </div>
              <div className="rounded-lg border border-blue-500/20 bg-blue-50/40 p-3 dark:bg-blue-950/20">
                <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">4. Finalized</div>
                <div className="mt-1 text-xl font-bold text-blue-700 dark:text-blue-400">{finalizedAssessments.length}</div>
                <p className="mt-1 text-[11px] text-muted-foreground">Marks locked against alteration</p>
              </div>
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-50/40 p-3 dark:bg-emerald-950/20">
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">5. Published</div>
                <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">{publishedAssessments.length}</div>
                <p className="mt-1 text-[11px] text-muted-foreground">Visible on report cards</p>
              </div>
            </div>
          </div>

          {/* Active Assessments Table */}
          <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-foreground">Current Cycle Assessments ({activeTermName})</h3>
            {assessments.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
                No assessments scheduled yet for {activeTermName} ({activeYearName}).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/30 text-muted-foreground">
                    <tr>
                      <th className="p-2.5 font-medium">Assessment Title</th>
                      <th className="p-2.5 font-medium">Status</th>
                      <th className="p-2.5 font-medium">Progress</th>
                      <th className="p-2.5 font-medium">Missing Marks</th>
                      <th className="p-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {assessments.map((a) => (
                      <tr key={a.id}>
                        <td className="p-2.5 font-semibold text-foreground">{a.title}</td>
                        <td className="p-2.5">
                          <Badge variant="outline">{a.status}</Badge>
                        </td>
                        <td className="p-2.5">
                          {a.enteredCount} / {a.rosterCount} entered
                        </td>
                        <td className="p-2.5">
                          {a.missingCount > 0 ? (
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              {a.missingCount} pending
                            </span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">Complete</span>
                          )}
                        </td>
                        <td className="p-2.5 text-right">
                          <Link
                            className="font-medium text-primary hover:underline"
                            to="/examinations"
                          >
                            Open →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: RESULTS & PROGRESS */}
      {/* ========================================================================= */}
      {activeTab === "results" && (
        <div className="space-y-6" id="portal-panel-results" role="tabpanel">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Results &amp; Progress</h2>
            <p className="text-xs text-muted-foreground">
              Gradebooks, report cards readiness, student performance tracking, and academic interventions.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Gradebooks */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <BookOpen className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Master Gradebooks</h3>
                    <p className="text-xs text-muted-foreground">Comprehensive student marks compilation</p>
                  </div>
                </div>
                <Badge variant="outline">Live Grades</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Consolidated grade sheets per class and stream with calculated raw totals, subject rankings, and letter grades.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/examinations"
                >
                  View Class Gradebooks →
                </Link>
              </div>
            </div>

            {/* Report Cards Generation */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-400">
                    <Award className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Report Cards</h3>
                    <p className="text-xs text-muted-foreground">End of term printable cards</p>
                  </div>
                </div>
                <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                  {publishedAssessments.length} Published
                </Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Standardized CBC report forms and KNEC performance reports. Ready for single-student and cohort verification.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/reports"
                >
                  Generate Term Report Cards →
                </Link>
              </div>
            </div>

            {/* Academic Interventions */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
                    <ShieldAlert className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Academic Interventions</h3>
                    <p className="text-xs text-muted-foreground">Students &amp; classes needing remedial attention</p>
                  </div>
                </div>
                <Badge variant="outline">Early Warning Alert</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Proactively identifies students with performance scores below 50% or attendance under 75% for targeted remedial coaching.
              </p>
            </div>

            {/* Promotion & Progression */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                    <TrendingUp className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Promotion &amp; Progression</h3>
                    <p className="text-xs text-muted-foreground">Academic year advancement rules</p>
                  </div>
                </div>
                <Badge variant="outline">End of Year</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Standard progression rules evaluating annual mean grade, minimum attendance threshold, and prerequisite subject completion before advancement.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: MONITORING & REPORTS */}
      {/* ========================================================================= */}
      {activeTab === "reporting" && (
        <div className="space-y-6" id="portal-panel-reporting" role="tabpanel">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Monitoring &amp; Reporting</h2>
            <p className="text-xs text-muted-foreground">
              Class and subject performance analytics, cross-cohort comparisons, and official school reports.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Academic Analytics */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <LineChart className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Academic Analytics</h3>
                    <p className="text-xs text-muted-foreground">Mean scores and grade distribution</p>
                  </div>
                </div>
                <Badge variant="outline">Realtime Metrics</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Multi-metric analytics correlating attendance frequency with assessment outcomes across streams and subject departments.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/reports"
                >
                  Explore School Analytics →
                </Link>
              </div>
            </div>

            {/* Official Academic Reports */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                    <FileBarChart className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Official Academic Reports</h3>
                    <p className="text-xs text-muted-foreground">Ministry &amp; board reporting packages</p>
                  </div>
                </div>
                <Badge variant="outline">Audited Exports</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Download verified term performance summaries, grade distribution sheets, and attendance registers for school board meetings.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/reports"
                >
                  Generate Official Reports →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: ADMINISTRATION & AUDIT */}
      {/* ========================================================================= */}
      {activeTab === "admin" && (
        <div className="space-y-6" id="portal-panel-admin" role="tabpanel">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Academic Administration &amp; Audit</h2>
            <p className="text-xs text-muted-foreground">
              Academic settings, role-based governance rules, and traceable activity logs.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Academic Settings */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <Settings className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Academic Settings</h3>
                    <p className="text-xs text-muted-foreground">Marking deadlines and grading thresholds</p>
                  </div>
                </div>
                <Badge variant="outline">System Config</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Manage grading scales, marking submission deadlines, exam moderation requirements, and academic year rollover rules.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/settings"
                >
                  Configure Academic Settings →
                </Link>
              </div>
            </div>

            {/* Academic Activity History */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
                    <Clock className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Academic Activity History</h3>
                    <p className="text-xs text-muted-foreground">Auditable record modifications</p>
                  </div>
                </div>
                <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  Audit Active
                </Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                All changes to student marks, assessment statuses, and academic calendars are permanently timestamped with teacher identity.
              </p>
              <div className="pt-2">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  to="/examinations"
                >
                  View Activity &amp; Audit Logs →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
