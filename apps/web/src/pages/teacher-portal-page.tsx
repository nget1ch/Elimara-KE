import { BarChart3, BookOpen, CalendarDays, CheckSquare, FileBarChart, MessagesSquare, Users } from "lucide-react";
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
  | "schemes"
  | "curriculum"
  | "resources"
  | "assignments"
  | "performance"
  | "behavior"
  | "parent-comm"
  | "interventions"
  | "withdrawal"
  | "create-assessments"
  | "gradebook"
  | "results-publication"
  | "grade-analytics"
  | "announcements"
  | "file-sharing"
  | "forums"
  | "projects"
  | "collaboration"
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
    urlSection === "schemes" ||
    urlSection === "curriculum" ||
    urlSection === "resources" ||
    urlSection === "assignments" ||
    urlSection === "performance" ||
    urlSection === "behavior" ||
    urlSection === "parent-comm" ||
    urlSection === "interventions" ||
    urlSection === "withdrawal" ||
    urlSection === "create-assessments" ||
    urlSection === "gradebook" ||
    urlSection === "results-publication" ||
    urlSection === "grade-analytics" ||
    urlSection === "announcements" ||
    urlSection === "file-sharing" ||
    urlSection === "forums" ||
    urlSection === "projects" ||
    urlSection === "collaboration" ||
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
              Classes and streams you are assigned to teach. View class rosters, student details,
              and teaching statistics.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="You have not been assigned to any classes yet. Once assigned, you'll see class details, student rosters, and engagement metrics."
              title="No classes assigned"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Class Management</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• View class roster and student lists</li>
                <li>• Track attendance by class</li>
                <li>• View class performance trends</li>
                <li>• Manage class-specific notices</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* My Subjects Section */}
      {activeSection === "subjects" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">My Subjects</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Teaching subjects and responsibilities. Manage subject-specific resources, schemes
              of work, and curriculum planning.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="You have not been assigned any subjects yet. Once assigned, you'll manage subject content and planning here."
              title="No subjects assigned"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Subject Management</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Link classes to subjects</li>
                <li>• Create schemes of work</li>
                <li>• Manage curriculum coverage</li>
                <li>• Organize teaching resources</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Lesson Planning Section */}
      {activeSection === "lessons" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Lesson Planning</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create and manage individual lesson plans with learning objectives, activities, and
              assessments.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Create Lesson Plan
            </Button>
            <Button variant="outline">
              View Templates
            </Button>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Create your first lesson plan to get started. Use templates or start from scratch."
              title="No lesson plans yet"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Lesson Plan Elements</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Learning objectives & outcomes</li>
                <li>• Instructional strategies</li>
                <li>• Classroom activities</li>
                <li>• Assessment methods</li>
                <li>• Resource requirements</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Quick Actions</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Browse lesson templates</li>
                <li>• Link to schemes of work</li>
                <li>• Share with colleagues</li>
                <li>• Archive old plans</li>
              </ul>
            </div>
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

      {/* Schemes of Work Section */}
      {activeSection === "schemes" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Schemes of Work</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Long-term teaching plans mapping curriculum to timetable and lesson sequences.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Create Scheme
            </Button>
            <Button variant="outline">
              View Examples
            </Button>
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-96"
              description="Create schemes of work to map your curriculum delivery across the academic term."
              title="No schemes created"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Scheme Components</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Curriculum topics & units</li>
                <li>• Teaching weeks & duration</li>
                <li>• Learning competencies</li>
                <li>• Assessment points</li>
                <li>• Resource allocation</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Benefits</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Plan entire term systematically</li>
                <li>• Track curriculum completion</li>
                <li>• Link to lesson plans</li>
                <li>• Monitor pacing & progress</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Curriculum Coverage Section */}
      {activeSection === "curriculum" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Curriculum Coverage</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Track and monitor curriculum completion across your subjects and classes.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Topics Covered",
                description: "Curriculum units completed",
                icon: FileBarChart,
                value: "0",
                subtext: "No data yet",
              }}
            />
            <SummaryCard
              item={{
                title: "Coverage %",
                description: "Overall curriculum progress",
                icon: BarChart3,
                value: "0%",
                subtext: "Not started",
              }}
            />
            <SummaryCard
              item={{
                title: "On Track",
                description: "Teaching schedule alignment",
                icon: CheckSquare,
                value: "—",
                subtext: "To be assessed",
              }}
            />
            <SummaryCard
              item={{
                title: "Remaining",
                description: "Topics still to cover",
                icon: BookOpen,
                value: "0",
                subtext: "Full curriculum",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Coverage tracking will display once you create schemes of work and link lesson plans."
              title="No coverage data available"
            />
          </div>
        </section>
      )}

      {/* Teaching Resources Section */}
      {activeSection === "resources" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Teaching Resources</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage your library of teaching materials, documents, and multimedia resources.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Upload Resource
            </Button>
            <Button variant="outline">
              Browse Library
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Total Resources",
                description: "Items in your library",
                icon: FileBarChart,
                value: "0",
                subtext: "Empty library",
              }}
            />
            <SummaryCard
              item={{
                title: "Documents",
                description: "PDFs, Word, etc.",
                icon: BookOpen,
                value: "0",
                subtext: "None uploaded",
              }}
            />
            <SummaryCard
              item={{
                title: "Media Files",
                description: "Images, videos, audio",
                icon: BarChart3,
                value: "0",
                subtext: "None available",
              }}
            />
            <SummaryCard
              item={{
                title: "Shared Items",
                description: "Resources shared with you",
                icon: Users,
                value: "0",
                subtext: "Nothing shared yet",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Upload teaching materials to build your resource library. You can organize by subject and topic."
              title="No resources uploaded"
            />
          </div>
        </section>
      )}

      {/* Assignments & Homework Section */}
      {activeSection === "assignments" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Assignments & Homework</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create, assign, and track student assignments and homework submissions.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Create Assignment
            </Button>
            <Button variant="outline">
              View Submissions
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Active Assignments",
                description: "Pending submissions",
                icon: CheckSquare,
                value: "0",
                subtext: "None assigned",
              }}
            />
            <SummaryCard
              item={{
                title: "Submissions",
                description: "Student responses",
                icon: FileBarChart,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Graded",
                description: "Marked assignments",
                icon: BarChart3,
                value: "0",
                subtext: "None yet",
              }}
            />
            <SummaryCard
              item={{
                title: "Pending Review",
                description: "Awaiting feedback",
                icon: MessagesSquare,
                value: "0",
                subtext: "All reviewed",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Create assignments to send to your students. Track submissions and provide feedback."
              title="No assignments created"
            />
          </div>
        </section>
      )}

      {/* Student Performance Analytics Section */}
      {activeSection === "performance" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Student Performance Analytics</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Analyze and track academic performance across your classes and students.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Class Average",
                description: "Mean performance score",
                icon: BarChart3,
                value: "—",
                subtext: "No assessments yet",
              }}
            />
            <SummaryCard
              item={{
                title: "High Performers",
                description: "Students above target",
                icon: CheckSquare,
                value: "0",
                subtext: "To be assessed",
              }}
            />
            <SummaryCard
              item={{
                title: "At Risk",
                description: "Students below target",
                icon: BarChart3,
                value: "0",
                subtext: "No data available",
              }}
            />
            <SummaryCard
              item={{
                title: "Trend",
                description: "Performance direction",
                icon: FileBarChart,
                value: "—",
                subtext: "Insufficient data",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Performance analytics will display once assessments are graded and submitted."
              title="No performance data available"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Analysis Tools</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• View class distribution curves</li>
                <li>• Compare performance by assessment</li>
                <li>• Track individual growth trends</li>
                <li>• Identify learning gaps</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Export Options</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Download class reports</li>
                <li>• Generate student transcripts</li>
                <li>• Create performance charts</li>
                <li>• Share with school leadership</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Behavior & Conduct Tracking Section */}
      {activeSection === "behavior" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Behavior & Conduct</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Track student behavior incidents, discipline records, and positive conduct.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Log Incident
            </Button>
            <Button variant="outline">
              View All Records
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Total Incidents",
                description: "Recorded in term",
                icon: FileBarChart,
                value: "0",
                subtext: "No incidents",
              }}
            />
            <SummaryCard
              item={{
                title: "High Priority",
                description: "Serious conduct issues",
                icon: CheckSquare,
                value: "0",
                subtext: "None recorded",
              }}
            />
            <SummaryCard
              item={{
                title: "Positive Records",
                description: "Excellence awards",
                icon: BarChart3,
                value: "0",
                subtext: "To be recorded",
              }}
            />
            <SummaryCard
              item={{
                title: "Trending",
                description: "Recent activity",
                icon: MessagesSquare,
                value: "—",
                subtext: "No data",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Start logging student behavior incidents and positive conduct records to build a comprehensive behavior profile."
              title="No behavior records yet"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Incident Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Attendance issues</li>
                <li>• Classroom disruption</li>
                <li>• Academic dishonesty</li>
                <li>• Safety concerns</li>
                <li>• Other violations</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Follow-up Actions</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Notify parents/guardians</li>
                <li>• Schedule conferences</li>
                <li>• Issue formal warnings</li>
                <li>• Escalate if needed</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Parent Communication Portal Section */}
      {activeSection === "parent-comm" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Parent Communication</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Send messages, notifications, and updates to parents and guardians.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Send Message
            </Button>
            <Button variant="outline">
              Message History
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Messages Sent",
                description: "Total communications",
                icon: MessagesSquare,
                value: "0",
                subtext: "None sent",
              }}
            />
            <SummaryCard
              item={{
                title: "Contacts",
                description: "Active parent contacts",
                icon: Users,
                value: "0",
                subtext: "No assignments",
              }}
            />
            <SummaryCard
              item={{
                title: "Read Rate",
                description: "Messages opened",
                icon: CheckSquare,
                value: "—",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Pending Replies",
                description: "Awaiting parent response",
                icon: FileBarChart,
                value: "0",
                subtext: "All current",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Use this portal to communicate important updates with parents and guardians about student progress and activities."
              title="No messages sent yet"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Message Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Progress reports</li>
                <li>• Attendance alerts</li>
                <li>• Behavior notifications</li>
                <li>• Event invitations</li>
                <li>• General announcements</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Communication Options</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Send to individual parents</li>
                <li>• Send to class groups</li>
                <li>• Schedule future messages</li>
                <li>• Use message templates</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Intervention Planning Section */}
      {activeSection === "interventions" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Intervention Planning</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create and track targeted support interventions for students needing extra help.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Create Intervention
            </Button>
            <Button variant="outline">
              View Active Plans
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Active Plans",
                description: "Ongoing interventions",
                icon: CheckSquare,
                value: "0",
                subtext: "None created",
              }}
            />
            <SummaryCard
              item={{
                title: "Students Supported",
                description: "In intervention",
                icon: Users,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Completed",
                description: "Successfully finished",
                icon: BarChart3,
                value: "0",
                subtext: "None yet",
              }}
            />
            <SummaryCard
              item={{
                title: "Success Rate",
                description: "Student progress %",
                icon: FileBarChart,
                value: "—",
                subtext: "To be assessed",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Identify struggling students and create targeted intervention plans to provide structured support."
              title="No interventions created"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Intervention Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Remedial instruction</li>
                <li>• Tutoring sessions</li>
                <li>• Behavioral support</li>
                <li>• Social-emotional coaching</li>
                <li>• Peer mentoring</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Plan Elements</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Learning objectives</li>
                <li>• Duration & frequency</li>
                <li>• Specific strategies</li>
                <li>• Progress monitoring</li>
                <li>• Parent involvement</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Student Withdrawal Section */}
      {activeSection === "withdrawal" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Student Withdrawal Management</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage student transfers, withdrawals, and exit procedures.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + New Withdrawal Request
            </Button>
            <Button variant="outline">
              View Records
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Pending Requests",
                description: "Awaiting approval",
                icon: FileBarChart,
                value: "0",
                subtext: "None pending",
              }}
            />
            <SummaryCard
              item={{
                title: "Approved This Term",
                description: "Completed withdrawals",
                icon: CheckSquare,
                value: "0",
                subtext: "None processed",
              }}
            />
            <SummaryCard
              item={{
                title: "Transfers",
                description: "Internal movements",
                icon: Users,
                value: "0",
                subtext: "No transfers",
              }}
            />
            <SummaryCard
              item={{
                title: "Appeals",
                description: "Under review",
                icon: MessagesSquare,
                value: "0",
                subtext: "None filed",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Process student transfers and withdrawals with proper documentation and school procedures."
              title="No withdrawal requests"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Withdrawal Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Academic transfer</li>
                <li>• Family relocation</li>
                <li>• Independent study</li>
                <li>• Alternative school</li>
                <li>• Graduation</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Required Documents</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Final transcript</li>
                <li>• Academic records</li>
                <li>• Conduct record</li>
                <li>• Parent consent</li>
                <li>• Destination school info</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Create Assessments Section */}
      {activeSection === "create-assessments" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Create Assessments</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Design and configure new assessments, quizzes, and exams for your classes.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + New Assessment
            </Button>
            <Button variant="outline">
              Assessment Templates
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Total Assessments",
                description: "Created this term",
                icon: FileBarChart,
                value: "0",
                subtext: "None created",
              }}
            />
            <SummaryCard
              item={{
                title: "Published",
                description: "Ready for grading",
                icon: CheckSquare,
                value: "0",
                subtext: "None published",
              }}
            />
            <SummaryCard
              item={{
                title: "In Progress",
                description: "Being created",
                icon: BarChart3,
                value: "0",
                subtext: "None in draft",
              }}
            />
            <SummaryCard
              item={{
                title: "Archived",
                description: "Previous term",
                icon: FileBarChart,
                value: "0",
                subtext: "No archives",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Create new assessments to evaluate student understanding and track progress."
              title="No assessments created"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Assessment Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Multiple choice quizzes</li>
                <li>• Short answer tests</li>
                <li>• Essays & projects</li>
                <li>• Practical examinations</li>
                <li>• Mixed format exams</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Configuration Options</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Set total marks & weightage</li>
                <li>• Define pass/fail thresholds</li>
                <li>• Schedule date & time</li>
                <li>• Assign to classes</li>
                <li>• Set grading rubric</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Grade Book Section */}
      {activeSection === "gradebook" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Grade Book</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter, view, and manage student grades across all assessments and classes.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Enter Grades
            </Button>
            <Button variant="outline">
              View All Marks
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Assessments",
                description: "With grades entered",
                icon: FileBarChart,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Complete",
                description: "Fully graded",
                icon: CheckSquare,
                value: "0%",
                subtext: "None finished",
              }}
            />
            <SummaryCard
              item={{
                title: "In Progress",
                description: "Partial grades",
                icon: BarChart3,
                value: "0%",
                subtext: "None started",
              }}
            />
            <SummaryCard
              item={{
                title: "Pending Review",
                description: "Awaiting verification",
                icon: FileBarChart,
                value: "0",
                subtext: "All reviewed",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Enter student grades in the grade book. View all marks in a table format for easy management."
              title="No grades entered"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Grade Entry Methods</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Spreadsheet-style entry</li>
                <li>• Individual student entry</li>
                <li>• Bulk import from CSV</li>
                <li>• Mobile/tablet friendly</li>
                <li>• Auto-calculate totals</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Grade Management</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Weight individual marks</li>
                <li>• Calculate GPA/averages</li>
                <li>• Compare to class average</li>
                <li>• Flag anomalies</li>
                <li>• Track grade history</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Results Publication Section */}
      {activeSection === "results-publication" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Results Publication</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Review, verify, and publish assessment results to students and parents.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Publish Results
            </Button>
            <Button variant="outline">
              View Publication History
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Ready to Publish",
                description: "Verified & approved",
                icon: CheckSquare,
                value: "0",
                subtext: "None ready",
              }}
            />
            <SummaryCard
              item={{
                title: "Published",
                description: "Released to students",
                icon: FileBarChart,
                value: "0",
                subtext: "None published",
              }}
            />
            <SummaryCard
              item={{
                title: "Pending Approval",
                description: "Awaiting head approval",
                icon: BarChart3,
                value: "0",
                subtext: "None pending",
              }}
            />
            <SummaryCard
              item={{
                title: "Appeals",
                description: "Grade disputes filed",
                icon: MessagesSquare,
                value: "0",
                subtext: "No appeals",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Publish finalized results to make grades visible to students and parents."
              title="No results to publish"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Pre-Publication Checks</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Verify all marks entered</li>
                <li>• Check for anomalies</li>
                <li>• Review grade distribution</li>
                <li>• Validate calculations</li>
                <li>• Get approval signatures</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Publication Options</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Public to all students</li>
                <li>• Release by class/group</li>
                <li>• Schedule future release</li>
                <li>• Send notifications</li>
                <li>• Generate report cards</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Grade Analytics Section */}
      {activeSection === "grade-analytics" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Grade Analytics</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Analyze grade distributions, trends, and assessment effectiveness.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Class Average",
                description: "Mean grade score",
                icon: BarChart3,
                value: "—",
                subtext: "No grades available",
              }}
            />
            <SummaryCard
              item={{
                title: "Pass Rate",
                description: "% students passing",
                icon: CheckSquare,
                value: "—",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Std Deviation",
                description: "Grade spread",
                icon: FileBarChart,
                value: "—",
                subtext: "To be calculated",
              }}
            />
            <SummaryCard
              item={{
                title: "Top Score",
                description: "Highest mark achieved",
                icon: BarChart3,
                value: "—",
                subtext: "No grades",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Grade analytics will display once assessments are graded and published."
              title="No analytics data available"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Analysis Views</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Grade distribution charts</li>
                <li>• Trend analysis over time</li>
                <li>• By assessment comparison</li>
                <li>• Student ranking/percentiles</li>
                <li>• Subject/skill breakdown</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Insights & Reports</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Assessment difficulty index</li>
                <li>• Discrimination analysis</li>
                <li>• Question performance</li>
                <li>• Growth tracking</li>
                <li>• Export analytics reports</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Class Announcements Section */}
      {activeSection === "announcements" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Class Announcements</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Post and manage important announcements for your classes.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + New Announcement
            </Button>
            <Button variant="outline">
              View All
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Total Posted",
                description: "This term",
                icon: MessagesSquare,
                value: "0",
                subtext: "None posted",
              }}
            />
            <SummaryCard
              item={{
                title: "Active",
                description: "Currently visible",
                icon: CheckSquare,
                value: "0",
                subtext: "No active posts",
              }}
            />
            <SummaryCard
              item={{
                title: "Views",
                description: "Total student views",
                icon: FileBarChart,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Engagement",
                description: "Comments & replies",
                icon: BarChart3,
                value: "0",
                subtext: "None yet",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Post class announcements to keep all students informed about important updates and deadlines."
              title="No announcements posted"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Announcement Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Lesson updates & changes</li>
                <li>• Assignment deadlines</li>
                <li>• Assessment schedules</li>
                <li>• Class activities</li>
                <li>• General notices</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Features</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Schedule future posts</li>
                <li>• Pin important updates</li>
                <li>• Manage post visibility</li>
                <li>• Track engagement</li>
                <li>• Archive old posts</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* File Sharing & Resources Section */}
      {activeSection === "file-sharing" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">File Sharing & Resources</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Share files, documents, and learning materials with your classes.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Upload File
            </Button>
            <Button variant="outline">
              Manage Files
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Total Files",
                description: "Shared resources",
                icon: FileBarChart,
                value: "0",
                subtext: "None shared",
              }}
            />
            <SummaryCard
              item={{
                title: "By Class",
                description: "Active shares",
                icon: CheckSquare,
                value: "0",
                subtext: "No distributions",
              }}
            />
            <SummaryCard
              item={{
                title: "Downloads",
                description: "Total student downloads",
                icon: BarChart3,
                value: "0",
                subtext: "No activity",
              }}
            />
            <SummaryCard
              item={{
                title: "Storage Used",
                description: "GB / allocated",
                icon: FileBarChart,
                value: "0 GB",
                subtext: "Full quota available",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Upload and organize teaching materials, documents, and resources for easy student access."
              title="No files uploaded"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Supported File Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Documents (PDF, Word)</li>
                <li>• Presentations</li>
                <li>• Spreadsheets</li>
                <li>• Images & media</li>
                <li>• Audio/video files</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Organization Tools</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Organize by folder</li>
                <li>• Tag & categorize</li>
                <li>• Set access permissions</li>
                <li>• Track download stats</li>
                <li>• Version control</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Discussion Forums Section */}
      {activeSection === "forums" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Discussion Forums</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Facilitate class discussions and Q&A forums for collaborative learning.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + New Discussion
            </Button>
            <Button variant="outline">
              View All Threads
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Active Discussions",
                description: "Open threads",
                icon: MessagesSquare,
                value: "0",
                subtext: "None started",
              }}
            />
            <SummaryCard
              item={{
                title: "Total Posts",
                description: "All contributions",
                icon: FileBarChart,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Participation",
                description: "% of students active",
                icon: BarChart3,
                value: "—",
                subtext: "To be assessed",
              }}
            />
            <SummaryCard
              item={{
                title: "Unanswered",
                description: "Questions pending",
                icon: CheckSquare,
                value: "0",
                subtext: "None pending",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Create discussion threads to encourage peer learning and collaborative problem-solving."
              title="No discussions started"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Forum Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Q&A forums</li>
                <li>• General discussions</li>
                <li>• Subject-specific topics</li>
                <li>• Assignment discussions</li>
                <li>• Peer feedback</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Moderation Tools</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Mark answer as correct</li>
                <li>• Pin important threads</li>
                <li>• Moderate content</li>
                <li>• Lock/close discussions</li>
                <li>• Award badges</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Collaborative Projects Section */}
      {activeSection === "projects" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Collaborative Projects</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create and manage group projects with teamwork and submission tracking.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + New Project
            </Button>
            <Button variant="outline">
              View All Projects
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Active Projects",
                description: "In progress",
                icon: FileBarChart,
                value: "0",
                subtext: "None assigned",
              }}
            />
            <SummaryCard
              item={{
                title: "Teams",
                description: "Groups formed",
                icon: Users,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Submissions",
                description: "Completed work",
                icon: CheckSquare,
                value: "0",
                subtext: "None submitted",
              }}
            />
            <SummaryCard
              item={{
                title: "Graded",
                description: "Projects evaluated",
                icon: BarChart3,
                value: "0",
                subtext: "None assessed",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Create group projects to promote teamwork, collaboration, and practical application of learning."
              title="No projects created"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Project Management</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Define project goals</li>
                <li>• Assign team members</li>
                <li>• Set milestones</li>
                <li>• Manage deadlines</li>
                <li>• Track progress</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Collaboration Features</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Shared workspace</li>
                <li>• File uploads</li>
                <li>• Team chat</li>
                <li>• Peer evaluation</li>
                <li>• Progress comments</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Teacher Collaboration Section */}
      {activeSection === "collaboration" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Teacher Collaboration</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Collaborate with other teachers and staff on shared initiatives and curriculum.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Start Collaboration
            </Button>
            <Button variant="outline">
              View Collaborations
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Active Collaborations",
                description: "Ongoing initiatives",
                icon: Users,
                value: "0",
                subtext: "None active",
              }}
            />
            <SummaryCard
              item={{
                title: "Collaborators",
                description: "Teachers involved",
                icon: CheckSquare,
                value: "0",
                subtext: "No connections",
              }}
            />
            <SummaryCard
              item={{
                title: "Shared Resources",
                description: "Exchange documents",
                icon: FileBarChart,
                value: "0",
                subtext: "None shared",
              }}
            />
            <SummaryCard
              item={{
                title: "Discussions",
                description: "Shared planning",
                icon: MessagesSquare,
                value: "0",
                subtext: "No data",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Collaborate with colleagues on curriculum planning, lesson design, and professional learning."
              title="No collaborations started"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Collaboration Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Subject departments</li>
                <li>• Grade level teams</li>
                <li>• Curriculum planning</li>
                <li>• Professional development</li>
                <li>• Inter-school projects</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Shared Tools</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Shared workspace</li>
                <li>• Document repository</li>
                <li>• Planning calendar</li>
                <li>• Discussion threads</li>
                <li>• Resource library</li>
              </ul>
            </div>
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
