import {
  ArrowLeftRight,
  ArrowUpRight,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  Search,
  UserRoundPlus,
  UsersRound,
  Waypoints,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSchoolData, useSchoolList } from "@/lib/api/school-data";

type StudentStatus = "ACTIVE" | "WITHDRAWN" | "TRANSFERRED" | "GRADUATED";
type TransferStatus = "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | "CANCELLED";
type RecentStudent = {
  id: string;
  admissionNumber: string;
  givenName: string;
  familyName: string;
  createdAt: string;
};
type RecentTransfer = {
  id: string;
  type: "INTERNAL" | "INTER_SCHOOL";
  status: TransferStatus;
  effectiveDate: string;
  createdAt: string;
};
type TransferBranch = { id: string; name: string; permissions: string[] };

function useStudentCount(status?: StudentStatus, enabled = true) {
  return useSchoolList<{ id: string }>(
    "/students",
    {
      limit: 1,
      offset: 0,
      status,
    },
    { enabled },
  );
}

function formatTransferType(type: RecentTransfer["type"]) {
  return type === "INTERNAL" ? "Internal transfer" : "Inter-school transfer";
}

function formatTransferStatus(status: TransferStatus) {
  return status.toLowerCase().replaceAll("_", " ");
}

function RecentTransferList({
  data,
  error,
  isLoading,
  onRetry,
  emptyMessage,
}: {
  data: RecentTransfer[] | undefined;
  error: Error | null;
  isLoading: boolean;
  onRetry: () => void;
  emptyMessage: string;
}) {
  if (isLoading) {
    return (
      <p aria-live="polite" className="py-3 text-sm text-muted-foreground" role="status">
        Loading recent transfers...
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3">
        <RequestError error={error} />
        <Button onClick={onRetry} size="sm" type="button" variant="outline">
          Retry recent transfers
        </Button>
      </div>
    );
  }
  if (!data?.length) {
    return <p className="py-3 text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  return (
    <ul className="divide-y">
      {data.map((transfer) => (
        <li
          className="flex flex-col gap-1 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
          key={transfer.id}
        >
          <div className="min-w-0">
            <p className="text-sm font-medium">{formatTransferType(transfer.type)}</p>
            <p className="text-xs capitalize text-muted-foreground">
              {formatTransferStatus(transfer.status)}
            </p>
          </div>
          <time className="shrink-0 text-xs text-muted-foreground" dateTime={transfer.createdAt}>
            Requested {formatRegistrationDate(transfer.createdAt)} · Effective{" "}
            {formatRegistrationDate(transfer.effectiveDate)}
          </time>
        </li>
      ))}
    </ul>
  );
}

function BranchTransferSummary({ branch }: { branch: TransferBranch }) {
  const transfers = useSchoolList<RecentTransfer>(
    `/branches/${encodeURIComponent(branch.id)}/student-transfers`,
    { limit: 5, offset: 0 },
  );

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-base">{branch.name} transfers</CardTitle>
      </CardHeader>
      <CardContent>
        <p aria-live="polite" className="mb-3 text-sm font-medium">
          {transfers.isLoading
            ? "Loading transfer total..."
            : transfers.error
              ? "Transfer total unavailable"
              : `${transfers.data?.meta.total ?? "Unavailable"} transfer records`}
        </p>
        {transfers.error ? (
          <div className="space-y-3">
            <RequestError error={transfers.error} />
            <Button
              onClick={() => void transfers.refetch()}
              size="sm"
              type="button"
              variant="outline"
            >
              Retry {branch.name.toLowerCase()} transfers
            </Button>
          </div>
        ) : (
          <RecentTransferList
            data={transfers.data?.data}
            emptyMessage="No transfers are recorded for this branch."
            error={null}
            isLoading={transfers.isLoading}
            onRetry={() => void transfers.refetch()}
          />
        )}
      </CardContent>
    </Card>
  );
}

function StudentCountCard({
  title,
  description,
  count,
  isLoading,
  error,
  onRetry,
}: {
  title: string;
  description: string;
  count: number | undefined;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p aria-live="polite" className="text-2xl font-semibold tracking-tight">
          {isLoading ? "Loading..." : error || count === undefined ? "Unavailable" : count}
        </p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
        {error && (
          <div className="mt-3 space-y-2">
            <RequestError error={error} />
            <Button onClick={onRetry} size="sm" type="button" variant="outline">
              Retry {title.toLowerCase()}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function formatRegistrationDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function RegistrarDashboardPage() {
  const { school } = useAuth();
  const navigate = useNavigate();
  const permissions = new Set(school?.permissions ?? []);
  const canReadStudents = Boolean(school?.id && permissions.has("students.profile.read"));
  const canReadGuardians = Boolean(school?.id && permissions.has("guardians.profile.read"));
  const canReadAdmissions = permissions.has("admissions.application.read");
  const canStartRegistration =
    canReadAdmissions &&
    (permissions.has("admissions.application.create") ||
      permissions.has("admissions.application.admit"));
  const canReadStudentReports = canReadStudents && permissions.has("reports.students.read");
  const canReadTransfers = permissions.has("students.transfer.read");
  const [search, setSearch] = useState("");

  const guardianCount = useSchoolList<{ id: string }>(
    "/guardians",
    { limit: 1, offset: 0 },
    { enabled: canReadGuardians },
  );
  const transferBranches = useSchoolData<{ data: TransferBranch[] }>(
    "/student-transfers/branches",
    {},
    { enabled: Boolean(school?.id) && !canReadTransfers },
  );
  const readableTransferBranches = (transferBranches.data?.data ?? []).filter((branch) =>
    branch.permissions.includes("students.transfer.read"),
  );
  const hasBranchTransferAccess = (transferBranches.data?.data ?? []).some((branch) =>
    branch.permissions.some((permission) => permission.startsWith("students.transfer.")),
  );
  const schoolTransfers = useSchoolList<RecentTransfer>(
    "/student-transfers",
    { limit: 5, offset: 0 },
    { enabled: canReadTransfers },
  );

  const totalStudents = useStudentCount(undefined, canReadStudents);
  const activeStudents = useStudentCount("ACTIVE", canReadStudents);
  const withdrawnStudents = useStudentCount("WITHDRAWN", canReadStudents);
  const transferredStudents = useStudentCount("TRANSFERRED", canReadStudents);
  const graduatedStudents = useStudentCount("GRADUATED", canReadStudents);
  const recentStudents = useSchoolList<RecentStudent>(
    "/students",
    { limit: 5, offset: 0, sortBy: "createdAt", sortOrder: "desc" },
    { enabled: canReadStudents },
  );

  const counts: Array<{
    title: string;
    description: string;
    query: ReturnType<typeof useStudentCount>;
  }> = [
    {
      title: "Total registered students",
      description: "All student records registered in this school.",
      query: totalStudents,
    },
    {
      title: "Active students",
      description: "Students currently marked active.",
      query: activeStudents,
    },
    {
      title: "Withdrawn students",
      description: "Students with withdrawn status.",
      query: withdrawnStudents,
    },
    {
      title: "Transferred students",
      description: "Students with transferred status.",
      query: transferredStudents,
    },
    {
      title: "Graduated students",
      description: "Students with graduated status.",
      query: graduatedStudents,
    },
  ];

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = search.trim();
    if (term) navigate(`/students?q=${encodeURIComponent(term)}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        description="A focused workspace for student registration, records, guardians, placements, and authorized transfers."
        eyebrow={<p className="text-sm font-medium text-primary">Registrar / Student Records</p>}
        title="Student Records dashboard"
      />

      {canReadStudents ? (
        <>
          <section aria-labelledby="registrar-statistics-heading" className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold" id="registrar-statistics-heading">
                Student records at a glance
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Counts are supplied by the active school’s student register.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {counts.map(({ title, description, query }) => (
                <StudentCountCard
                  count={query.data?.meta.total}
                  description={description}
                  error={query.error}
                  isLoading={query.isLoading}
                  key={title}
                  onRetry={() => void query.refetch()}
                  title={title}
                />
              ))}
              {canReadGuardians && (
                <StudentCountCard
                  count={guardianCount.data?.meta.total}
                  description="Guardian profiles in this school's authorized directory."
                  error={guardianCount.error}
                  isLoading={guardianCount.isLoading}
                  onRetry={() => void guardianCount.refetch()}
                  title="Guardian records"
                />
              )}
              {canReadTransfers && (
                <StudentCountCard
                  count={schoolTransfers.data?.meta.total}
                  description="Transfer records visible at the authorized school scope."
                  error={schoolTransfers.error}
                  isLoading={schoolTransfers.isLoading}
                  onRetry={() => void schoolTransfers.refetch()}
                  title="Student transfers"
                />
              )}
            </div>
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardList aria-hidden="true" className="size-4 text-primary" />
                  Recent student registrations
                </CardTitle>
              </CardHeader>
              <CardContent>
                {recentStudents.isLoading ? (
                  <p
                    aria-live="polite"
                    className="py-4 text-sm text-muted-foreground"
                    role="status"
                  >
                    Loading recent registrations...
                  </p>
                ) : recentStudents.isError ? (
                  <div className="space-y-3">
                    <RequestError error={recentStudents.error} />
                    <Button
                      onClick={() => void recentStudents.refetch()}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Retry recent registrations
                    </Button>
                  </div>
                ) : recentStudents.data?.data.length ? (
                  <ul className="divide-y">
                    {recentStudents.data.data.map((student) => (
                      <li
                        className="flex flex-col gap-1 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
                        key={student.id}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {student.givenName} {student.familyName}
                          </p>
                          <p className="text-xs text-muted-foreground">{student.admissionNumber}</p>
                        </div>
                        <time
                          className="shrink-0 text-xs text-muted-foreground"
                          dateTime={student.createdAt}
                        >
                          {formatRegistrationDate(student.createdAt)}
                        </time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-4 text-sm text-muted-foreground">
                    No student registrations have been recorded yet.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Enrolment breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-6 text-muted-foreground">
                  Class or programme totals are not available in the current student APIs. Open an
                  individual student record to review its recorded placements.
                </p>
              </CardContent>
            </Card>
          </div>
          {canReadTransfers && (
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="text-base">Recent student transfers</CardTitle>
              </CardHeader>
              <CardContent>
                <RecentTransferList
                  data={schoolTransfers.data?.data}
                  emptyMessage="No student transfers have been recorded yet."
                  error={schoolTransfers.error}
                  isLoading={schoolTransfers.isLoading}
                  onRetry={() => void schoolTransfers.refetch()}
                />
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-base">Student statistics unavailable</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-6 text-muted-foreground">
              Student records require the server-granted students.profile.read permission. No
              student statistics or recent registrations were requested.
            </p>
          </CardContent>
        </Card>
      )}

      {canReadGuardians && !canReadStudents && (
        <StudentCountCard
          count={guardianCount.data?.meta.total}
          description="Guardian profiles in this school's authorized directory."
          error={guardianCount.error}
          isLoading={guardianCount.isLoading}
          onRetry={() => void guardianCount.refetch()}
          title="Guardian records"
        />
      )}

      {!canReadTransfers && readableTransferBranches.length > 0 && (
        <section aria-labelledby="registrar-branch-transfers-heading" className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold" id="registrar-branch-transfers-heading">
              Transfers in authorized branches
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Counts and recent records are shown separately for each branch you can read; they are
              not combined into a school-wide total.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {readableTransferBranches.map((branch) => (
              <BranchTransferSummary branch={branch} key={branch.id} />
            ))}
          </div>
        </section>
      )}
      {!canReadTransfers && transferBranches.error && (
        <section aria-label="Transfer access status" className="space-y-3">
          <RequestError error={transferBranches.error} />
          <Button
            onClick={() => void transferBranches.refetch()}
            size="sm"
            type="button"
            variant="outline"
          >
            Retry transfer access check
          </Button>
        </section>
      )}
      {canReadTransfers && !canReadStudents && (
        <>
          <StudentCountCard
            count={schoolTransfers.data?.meta.total}
            description="Transfer records visible at the authorized school scope."
            error={schoolTransfers.error}
            isLoading={schoolTransfers.isLoading}
            onRetry={() => void schoolTransfers.refetch()}
            title="Student transfers"
          />
          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Recent student transfers</CardTitle>
            </CardHeader>
            <CardContent>
              <RecentTransferList
                data={schoolTransfers.data?.data}
                emptyMessage="No student transfers have been recorded yet."
                error={schoolTransfers.error}
                isLoading={schoolTransfers.isLoading}
                onRetry={() => void schoolTransfers.refetch()}
              />
            </CardContent>
          </Card>
        </>
      )}

      <section aria-labelledby="registrar-actions-heading" className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold" id="registrar-actions-heading">
            Student records actions
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Shortcuts are shown only when the current school permissions support them.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {canReadStudents && (
            <Button
              asChild
              className="h-auto min-h-11 justify-between whitespace-normal"
              variant="outline"
            >
              <Link to="/students">
                <span className="flex items-center gap-2">
                  <GraduationCap aria-hidden="true" className="size-4" />
                  Open Student Register
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </Button>
          )}
          {canReadGuardians && (
            <Button
              asChild
              className="h-auto min-h-11 justify-between whitespace-normal"
              variant="outline"
            >
              <Link to="/students?tab=guardians">
                <span className="flex items-center gap-2">
                  <UsersRound aria-hidden="true" className="size-4" />
                  Open Guardians Directory
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </Button>
          )}
          {canReadStudents && (
            <Button
              asChild
              className="h-auto min-h-11 justify-between whitespace-normal"
              variant="outline"
            >
              <Link to="/students">
                <span className="flex items-center gap-2">
                  <Waypoints aria-hidden="true" className="size-4" />
                  Student placement histories
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </Button>
          )}
          {canStartRegistration && (
            <Button
              asChild
              className="h-auto min-h-11 justify-between whitespace-normal"
              variant="outline"
            >
              <Link to="/admissions">
                <span className="flex items-center gap-2">
                  <UserRoundPlus aria-hidden="true" className="size-4" />
                  Student registration
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </Button>
          )}
          {(canReadTransfers || hasBranchTransferAccess) && (
            <Button
              asChild
              className="h-auto min-h-11 justify-between whitespace-normal"
              variant="outline"
            >
              <Link to="/student-transfers">
                <span className="flex items-center gap-2">
                  <ArrowLeftRight aria-hidden="true" className="size-4" />
                  Manage student transfers
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </Button>
          )}
          {canReadStudents && (
            <form className="flex gap-2" onSubmit={submitSearch}>
              <label className="sr-only" htmlFor="registrar-student-search">
                Search student records by name or admission number
              </label>
              <input
                className="h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                id="registrar-student-search"
                maxLength={100}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name or admission number"
                type="search"
                value={search}
              />
              <Button aria-label="Search student records" disabled={!search.trim()} type="submit">
                <Search aria-hidden="true" className="size-4" />
              </Button>
            </form>
          )}
          {canReadStudentReports && (
            <Button
              asChild
              className="h-auto min-h-11 justify-between whitespace-normal"
              variant="outline"
            >
              <Link to="/reports">
                <span className="flex items-center gap-2">
                  <FileBarChart aria-hidden="true" className="size-4" />
                  View student reports
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
            </Button>
          )}
        </div>
        {canReadStudents && (
          <p className="text-xs leading-5 text-muted-foreground">
            Open a student profile in the register to view its existing academic placement history.
          </p>
        )}
        {transferBranches.isLoading && !canReadTransfers && (
          <p aria-live="polite" className="text-xs text-muted-foreground" role="status">
            Checking authorized branch transfer access...
          </p>
        )}
      </section>

      <p className="text-xs leading-5 text-muted-foreground">
        The current API provides registration and transfer lists, but no school-wide activity feed
        for student profile edits or guardian relationship changes.
      </p>
    </div>
  );
}
