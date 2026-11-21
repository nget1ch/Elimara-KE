import { BarChart3, CalendarDays, CheckSquare, MessagesSquare, Users } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { DashboardPageHeading } from "@/components/dashboard/dashboard-primitives";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-states";

type TeacherSection =
  | "dashboard"
  | "timetable"
  | "tasks"
  | "notices"
  | "classes"
  | "subjects"
  | "lessons"
  | "students"
  | "attendance"
  | "marks"
  | "assessments"
  | "profile";

export function TeacherPortalPage() {
  const { school } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const permissions = new Set(school?.permissions ?? []);

  const canTeach = permissions.has("staff.teaching.read");

  const urlSection = (searchParams.get("section") ?? "dashboard") as TeacherSection;
  const activeSection: TeacherSection =
    urlSection === "dashboard" ||
    urlSection === "timetable" ||
    urlSection === "tasks" ||
    urlSection === "notices" ||
    urlSection === "classes" ||
    urlSection === "subjects" ||
    urlSection === "lessons" ||
    urlSection === "students" ||
    urlSection === "attendance" ||
    urlSection === "marks" ||
    urlSection === "assessments" ||
    urlSection === "profile"
      ? urlSection
      : "dashboard";

  if (!canTeach) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border p-8">
        <EmptyState
          description="Teacher access is not available for your account."
          title="Teacher portal unavailable"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DashboardPageHeading
        eyebrow="Teaching workspace"
        title="Teacher Portal"
        description="Manage your classes, lessons, students, and assessments all in one place."
      />

      {/* Dashboard Section */}
      {activeSection === "dashboard" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Today's Overview</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Your daily teaching summary and pending tasks.
            </p>
          </div>

          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Classes Taught",
                description: "Active teaching assignments",
                icon: Users,
                value: "0",
                subtext: "No classes assigned",
              }}
            />
            <SummaryCard
              item={{
                title: "Total Students",
                description: "Across all classes",
                icon: Users,
                value: "0",
                subtext: "No students enrolled",
              }}
            />
            <SummaryCard
              item={{
                title: "Attendance Rate",
                description: "Class attendance average",
                icon: CheckSquare,
                value: "N/A",
                subtext: "No attendance records",
              }}
            />
            <SummaryCard
              item={{
                title: "Pending Tasks",
                description: "Action items awaiting",
                icon: CheckSquare,
                value: "0",
                subtext: "All caught up",
              }}
            />
          </div>

          {/* Quick Actions */}
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <h4 className="font-semibold mb-4">Quick Actions</h4>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  const params = new URLSearchParams(searchParams);
                  params.set("section", "attendance");
                  setSearchParams(params);
                }}
                variant="outline"
              >
                Mark Attendance
              </Button>
              <Button
                onClick={() => {
                  const params = new URLSearchParams(searchParams);
                  params.set("section", "marks");
                  setSearchParams(params);
                }}
                variant="outline"
              >
                Enter Marks
              </Button>
              <Button
                onClick={() => {
                  const params = new URLSearchParams(searchParams);
                  params.set("section", "lessons");
                  setSearchParams(params);
                }}
                variant="outline"
              >
                Plan Lesson
              </Button>
              <Button
                onClick={() => {
                  const params = new URLSearchParams(searchParams);
                  params.set("section", "notices");
                  setSearchParams(params);
                }}
                variant="outline"
              >
                View Notices
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* My Timetable Section */}
      {activeSection === "timetable" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Timetable</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Your weekly lesson schedule.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Your timetable will appear here once you are assigned to classes."
              title="No timetable available"
            />
          </div>
        </section>
      )}

      {/* My Tasks & Reminders Section */}
      {activeSection === "tasks" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Tasks & Reminders</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Action items and upcoming deadlines.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="No pending tasks at the moment."
              title="All caught up"
            />
          </div>
        </section>
      )}

      {/* School Notices Section */}
      {activeSection === "notices" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">School Notices & Announcements</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Important school-wide updates and announcements.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="No school notices at this time."
              title="No announcements"
            />
          </div>
        </section>
      )}

      {/* My Classes Section */}
      {activeSection === "classes" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Classes</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Classes and streams you are assigned to teach.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="You have not been assigned to any classes yet."
              title="No classes assigned"
            />
          </div>
        </section>
      )}

      {/* My Subjects Section */}
      {activeSection === "subjects" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Subjects</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Teaching subjects and responsibilities.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="You have not been assigned any subjects yet."
              title="No subjects assigned"
            />
          </div>
        </section>
      )}

      {/* Lesson Planning Section */}
      {activeSection === "lessons" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Lesson Planning</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create and manage your lesson plans.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Create your first lesson plan to get started."
              title="No lesson plans"
            />
          </div>
        </section>
      )}

      {/* My Students Section */}
      {activeSection === "students" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Students</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Student lists from your assigned classes.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Your student list will appear once you are assigned to classes."
              title="No students assigned"
            />
          </div>
        </section>
      )}

      {/* Student Attendance Section */}
      {activeSection === "attendance" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Student Attendance</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Mark and track student attendance.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Attendance marking will be available once classes are assigned."
              title="No attendance records"
            />
          </div>
        </section>
      )}

      {/* Marks Entry Section */}
      {activeSection === "marks" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Marks Entry</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter and submit student marks and grades.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Marks entry will be available when assessments are created."
              title="No marks to enter"
            />
          </div>
        </section>
      )}

      {/* Assessments Section */}
      {activeSection === "assessments" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Assessments & Exams</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create and manage assessments for your classes.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Create your first assessment to begin."
              title="No assessments created"
            />
          </div>
        </section>
      )}

      {/* My Profile Section */}
      {activeSection === "profile" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Profile</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage your personal details and account settings.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium">Email</label>
                <p className="text-sm text-muted-foreground mt-1">{school?.name ?? "Not available"}</p>
              </div>
              <Button variant="outline">Edit Profile</Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
