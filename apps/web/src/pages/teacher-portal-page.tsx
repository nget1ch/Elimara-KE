import { BarChart3, BookOpen, CalendarDays, CheckSquare, FileBarChart, MessagesSquare, Users } from "lucide-react";
import { Navigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { DashboardPageHeading } from "@/components/dashboard/dashboard-primitives";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { TeachingPortalLayout, type TeachingPortalTabId } from "@/components/layout/teaching-portal-layout";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/data-states";
import {
  getTeacherAssessments,
  getTeacherAttendance,
  getTeacherClasses,
  getTeacherStudents,
  getTeacherTimetable,
} from "@/lib/api/teaching";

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
  | "form-management"
  | "form-activities"
  | "welfare"
  | "form-reports"
  | "meetings"
  | "eot-processing"
  | "profile";

export function TeacherPortalPage() {
  const { school } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<TeachingPortalTabId>("dashboard");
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
    urlSection === "form-management" ||
    urlSection === "form-activities" ||
    urlSection === "welfare" ||
    urlSection === "form-reports" ||
    urlSection === "meetings" ||
    urlSection === "eot-processing" ||
    urlSection === "profile"
      ? urlSection
      : "dashboard";

  useEffect(() => {
    if (["dashboard", "timetable", "tasks", "notices", "classes", "students", "attendance", "marks"].includes(activeSection)) {
      setActiveTab(activeSection as TeachingPortalTabId);
    }
  }, [activeSection]);

  if (!canTeach) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <TeachingPortalLayout
      activeTab={activeTab as TeachingPortalTabId}
      onTabChange={(tab) => {
        const params = new URLSearchParams(searchParams);
        params.set("section", tab);
        setSearchParams(params);
      }}
    >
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
      {activeSection === "timetable" && <MyTimetableSection schoolId={school?.id ?? ""} />}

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
      {activeSection === "classes" && <MyClassesSection schoolId={school?.id ?? ""} />}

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
      {activeSection === "students" && <MyStudentsSection schoolId={school?.id ?? ""} />}

      {/* Student Attendance Section */}
      {activeSection === "attendance" && <MyAttendanceSection schoolId={school?.id ?? ""} />}

      {/* Marks Entry Section */}
      {activeSection === "marks" && <MyMarksSection schoolId={school?.id ?? ""} />}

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

      {/* Class Form Management Section */}
      {activeSection === "form-management" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Class Form Management</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage your class form registration and pastoral duties.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Add Student
            </Button>
            <Button variant="outline">
              View Form Register
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Students in Form",
                description: "Current roster",
                icon: Users,
                value: "0",
                subtext: "No students",
              }}
            />
            <SummaryCard
              item={{
                title: "Present Today",
                description: "Marked attendance",
                icon: CheckSquare,
                value: "0%",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Absent",
                description: "Not present",
                icon: FileBarChart,
                value: "0",
                subtext: "Full attendance",
              }}
            />
            <SummaryCard
              item={{
                title: "Late",
                description: "Late arrivals",
                icon: BarChart3,
                value: "0",
                subtext: "None recorded",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Manage your form class roster, attendance, and pastoral responsibilities here."
              title="No form assigned"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Form Duties</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Daily register marking</li>
                <li>• Monitor student welfare</li>
                <li>• Communicate with parents</li>
                <li>• Track attendance</li>
                <li>• Manage discipline</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Management Tools</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• View class roster</li>
                <li>• Take attendance</li>
                <li>• Send notices</li>
                <li>• Schedule meetings</li>
                <li>• Generate reports</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Form Period Activities Section */}
      {activeSection === "form-activities" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Form Period Activities</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Plan and track form period activities and character development.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Schedule Activity
            </Button>
            <Button variant="outline">
              Activity Templates
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Planned Activities",
                description: "This term",
                icon: CalendarDays,
                value: "0",
                subtext: "None scheduled",
              }}
            />
            <SummaryCard
              item={{
                title: "Completed",
                description: "Executed activities",
                icon: CheckSquare,
                value: "0",
                subtext: "None done",
              }}
            />
            <SummaryCard
              item={{
                title: "Participation",
                description: "% students engaged",
                icon: BarChart3,
                value: "—",
                subtext: "To be assessed",
              }}
            />
            <SummaryCard
              item={{
                title: "Feedback",
                description: "Student responses",
                icon: MessagesSquare,
                value: "0",
                subtext: "No data",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Plan meaningful form period activities to build character, community, and student development."
              title="No activities scheduled"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Activity Categories</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Character development</li>
                <li>• Team building</li>
                <li>• Career exploration</li>
                <li>• Health & wellness</li>
                <li>• Civic engagement</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Planning Features</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Schedule activities</li>
                <li>• Assign participants</li>
                <li>• Track attendance</li>
                <li>• Collect feedback</li>
                <li>• Document outcomes</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Student Welfare Section */}
      {activeSection === "welfare" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Student Welfare & Pastoral Care</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Monitor student wellbeing and provide pastoral support and counseling.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Log Concern
            </Button>
            <Button variant="outline">
              View Cases
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Active Cases",
                description: "Students being monitored",
                icon: Users,
                value: "0",
                subtext: "None active",
              }}
            />
            <SummaryCard
              item={{
                title: "Concerns Logged",
                description: "This term",
                icon: FileBarChart,
                value: "0",
                subtext: "No data",
              }}
            />
            <SummaryCard
              item={{
                title: "Resolved",
                description: "Cases closed",
                icon: CheckSquare,
                value: "0%",
                subtext: "None resolved",
              }}
            />
            <SummaryCard
              item={{
                title: "Pending Action",
                description: "Awaiting follow-up",
                icon: BarChart3,
                value: "0",
                subtext: "All current",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Document and track student welfare concerns to ensure early intervention and support."
              title="No welfare concerns logged"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Concern Categories</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Academic struggles</li>
                <li>• Behavioral issues</li>
                <li>• Social problems</li>
                <li>• Emotional concerns</li>
                <li>• Family situations</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Support Actions</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Schedule counseling</li>
                <li>• Involve parents/guardians</li>
                <li>• Create intervention plan</li>
                <li>• Monitor progress</li>
                <li>• Refer to specialists</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Form Teacher Reports Section */}
      {activeSection === "form-reports" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Form Teacher Reports</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Create and manage comprehensive form teacher reports and evaluations.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + New Report
            </Button>
            <Button variant="outline">
              View Templates
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Reports Created",
                description: "This term",
                icon: FileBarChart,
                value: "0",
                subtext: "None written",
              }}
            />
            <SummaryCard
              item={{
                title: "In Progress",
                description: "Being written",
                icon: CheckSquare,
                value: "0",
                subtext: "None started",
              }}
            />
            <SummaryCard
              item={{
                title: "Submitted",
                description: "Ready for review",
                icon: BarChart3,
                value: "0",
                subtext: "None submitted",
              }}
            />
            <SummaryCard
              item={{
                title: "Approved",
                description: "Finalized reports",
                icon: FileBarChart,
                value: "0",
                subtext: "None approved",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Write detailed form teacher reports evaluating student progress, behavior, and development."
              title="No reports created"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Report Components</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Academic progress</li>
                <li>• Behavioral assessment</li>
                <li>• Social development</li>
                <li>• Attendance record</li>
                <li>• Recommendations</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Report Features</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Use templates</li>
                <li>• Generate automatically</li>
                <li>• Parent feedback</li>
                <li>• Student reflections</li>
                <li>• Generate PDF/print</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Class Meetings & Minutes Section */}
      {activeSection === "meetings" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">Class Meetings & Minutes</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Schedule and document class meetings and meeting minutes.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              + Schedule Meeting
            </Button>
            <Button variant="outline">
              View Minutes
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Scheduled",
                description: "Upcoming meetings",
                icon: CalendarDays,
                value: "0",
                subtext: "None scheduled",
              }}
            />
            <SummaryCard
              item={{
                title: "Completed",
                description: "Held meetings",
                icon: CheckSquare,
                value: "0",
                subtext: "None held",
              }}
            />
            <SummaryCard
              item={{
                title: "Minutes",
                description: "Documented",
                icon: FileBarChart,
                value: "0",
                subtext: "None recorded",
              }}
            />
            <SummaryCard
              item={{
                title: "Action Items",
                description: "Outstanding",
                icon: BarChart3,
                value: "0",
                subtext: "All complete",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Schedule class meetings and document discussions with detailed minutes and action tracking."
              title="No meetings scheduled"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Meeting Types</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Class council meetings</li>
                <li>• Parent conferences</li>
                <li>• Progress reviews</li>
                <li>• Planning meetings</li>
                <li>• Special events</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Documentation</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Meeting agenda</li>
                <li>• Attendance tracking</li>
                <li>• Discussion notes</li>
                <li>• Decisions made</li>
                <li>• Action items & owners</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* End-of-Term Processing Section */}
      {activeSection === "eot-processing" && (
        <section className="space-y-4">
          <div>
            <h3 className="text-base font-semibold">End-of-Term Processing</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Complete term-end procedures and generate final reports and records.
            </p>
          </div>
          <div className="flex gap-2 mb-4">
            <Button variant="default">
              Start EOT Checklist
            </Button>
            <Button variant="outline">
              View Previous EOT
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              item={{
                title: "Completion %",
                description: "EOT tasks done",
                icon: BarChart3,
                value: "0%",
                subtext: "Not started",
              }}
            />
            <SummaryCard
              item={{
                title: "Tasks Remaining",
                description: "Outstanding",
                icon: CheckSquare,
                value: "0",
                subtext: "Full checklist",
              }}
            />
            <SummaryCard
              item={{
                title: "Reports Ready",
                description: "Final documents",
                icon: FileBarChart,
                value: "0",
                subtext: "None ready",
              }}
            />
            <SummaryCard
              item={{
                title: "Deadline",
                description: "Days remaining",
                icon: CalendarDays,
                value: "—",
                subtext: "To be set",
              }}
            />
          </div>
          <div className="rounded-lg border bg-card p-6 shadow-xs">
            <EmptyState
              className="min-h-64"
              description="Follow the end-of-term checklist to complete all required procedures, reports, and record finalization."
              title="EOT processing not started"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">EOT Checklist</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Finalize all grades</li>
                <li>• Complete reports</li>
                <li>• Verify records</li>
                <li>• Archive documents</li>
                <li>• Handover notes</li>
              </ul>
            </div>
            <div className="rounded-lg border bg-card p-4 shadow-xs">
              <h4 className="font-semibold text-sm">Documents Generated</h4>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>• Term summary reports</li>
                <li>• Student progress files</li>
                <li>• Class statistics</li>
                <li>• Attendance records</li>
                <li>• Recommendation letters</li>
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
    </TeachingPortalLayout>
  );
}

function MyStudentsSection({ schoolId }: { schoolId: string }) {
  const { data: students, isLoading, error } = useQuery({
    queryKey: ["teacher-students", schoolId],
    queryFn: () => getTeacherStudents(schoolId),
    enabled: !!schoolId,
  });

  if (isLoading) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Students</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <LoadingState message="Loading students..." />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Students</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <ErrorState message={error instanceof Error ? error.message : "Failed to load students"} />
        </div>
      </section>
    );
  }

  if (!students || students.length === 0) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Students</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <EmptyState
            className="min-h-96"
            description="Once you are assigned to classes with enrolled students, they will appear here."
            title="No students yet"
          />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">My Students</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {students.length} student{students.length !== 1 ? "s" : ""} across your classes
        </p>
      </div>

      <div className="rounded-lg border bg-card p-6 shadow-xs overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-left py-3 px-4 font-semibold">Admission No.</th>
              <th className="text-left py-3 px-4 font-semibold">Name</th>
              <th className="text-left py-3 px-4 font-semibold">Class</th>
              <th className="text-left py-3 px-4 font-semibold">Status</th>
              <th className="text-left py-3 px-4 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {students.map((student) => (
              <tr key={student.id} className="border-b hover:bg-muted/50">
                <td className="py-3 px-4">{student.admissionNumber}</td>
                <td className="py-3 px-4">{student.givenName} {student.familyName}</td>
                <td className="py-3 px-4">{student.className}</td>
                <td className="py-3 px-4">
                  <span className="inline-block px-2 py-1 rounded text-xs bg-emerald-100 text-emerald-800">
                    {student.status}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <Button size="sm" variant="ghost" className="text-xs">
                    View Profile
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MyClassesSection({ schoolId }: { schoolId: string }) {
  const { data: classes, isLoading, error } = useQuery({
    queryKey: ["teacher-classes", schoolId],
    queryFn: () => getTeacherClasses(schoolId),
    enabled: !!schoolId,
  });

  if (isLoading) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Classes</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Classes and streams you are assigned to teach.
          </p>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <LoadingState message="Loading classes..." />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Classes</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <ErrorState message={error instanceof Error ? error.message : "Failed to load classes"} />
        </div>
      </section>
    );
  }

  if (!classes || classes.length === 0) {
    return (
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
            description="You have not been assigned to any classes yet. Once assigned, you'll see class details, student rosters, and engagement metrics."
            title="No classes assigned"
          />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">My Classes</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {classes.length} class{classes.length !== 1 ? "es" : ""} assigned to you
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((cls) => (
          <div
            key={cls.id}
            className="rounded-lg border bg-card p-4 shadow-xs hover:shadow-md transition-shadow cursor-pointer"
          >
            <div className="space-y-3">
              <div>
                <h4 className="font-semibold">{cls.name}</h4>
                <p className="text-xs text-muted-foreground">
                  {cls.academicYearName} • Code: {cls.classCode}
                </p>
              </div>

              <div className="flex items-center gap-2 text-sm">
                <Users className="w-4 h-4 text-muted-foreground" />
                <span>{cls.studentCount} students</span>
              </div>

              {cls.subjects.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Subjects:</p>
                  <div className="flex flex-wrap gap-1">
                    {cls.subjects.map((subj) => (
                      <span
                        key={subj.id}
                        className="inline-block px-2 py-1 rounded bg-primary/10 text-xs text-primary"
                      >
                        {subj.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <Button size="sm" variant="outline" className="text-xs">
                  View Students
                </Button>
                <Button size="sm" variant="ghost" className="text-xs">
                  Manage
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MyTimetableSection({ schoolId }: { schoolId: string }) {
  const { data: lessons, isLoading, error } = useQuery({
    queryKey: ["teacher-timetable", schoolId],
    queryFn: () => getTeacherTimetable(schoolId),
    enabled: !!schoolId,
  });

  if (isLoading) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Timetable</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <LoadingState message="Loading timetable..." />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">My Timetable</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <ErrorState message={error instanceof Error ? error.message : "Failed to load timetable"} />
        </div>
      </section>
    );
  }

  if (!lessons || lessons.length === 0) {
    return (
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
            description="Your timetable will appear here once you are assigned to classes and timetable periods."
            title="No timetable available"
          />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">My Timetable</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {lessons.length} scheduled lesson{lessons.length !== 1 ? "s" : ""} this week
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {lessons.map((lesson) => (
          <div key={lesson.id} className="rounded-lg border bg-card p-4 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-primary">{lesson.weekday}</span>
              <span className="text-xs text-muted-foreground">
                {lesson.startsAt} – {lesson.endsAt}
              </span>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium">{lesson.className}</p>
              <p className="text-xs text-muted-foreground">{lesson.subjectName}</p>
              {lesson.roomName && (
                <p className="text-xs text-muted-foreground">Room: {lesson.roomName}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MyAttendanceSection({ schoolId }: { schoolId: string }) {
  const { data: registers, isLoading, error } = useQuery({
    queryKey: ["teacher-attendance", schoolId],
    queryFn: () => getTeacherAttendance(schoolId),
    enabled: !!schoolId,
  });

  if (isLoading) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">Student Attendance</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <LoadingState message="Loading attendance records..." />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">Student Attendance</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <ErrorState message={error instanceof Error ? error.message : "Failed to load attendance"} />
        </div>
      </section>
    );
  }

  if (!registers || registers.length === 0) {
    return (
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
            description="Attendance registers for your assigned classes will appear here."
            title="No attendance records"
          />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">Student Attendance</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {registers.length} attendance register{registers.length !== 1 ? "s" : ""}
        </p>
      </div>

      <div className="rounded-lg border bg-card p-6 shadow-xs overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-left py-3 px-4 font-semibold">Date</th>
              <th className="text-left py-3 px-4 font-semibold">Class</th>
              <th className="text-left py-3 px-4 font-semibold">Status</th>
              <th className="text-left py-3 px-4 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {registers.map((reg) => (
              <tr key={reg.id} className="border-b hover:bg-muted/50">
                <td className="py-3 px-4">{reg.date}</td>
                <td className="py-3 px-4 font-medium">{reg.className}</td>
                <td className="py-3 px-4">
                  <span
                    className={`inline-block px-2 py-1 rounded text-xs ${
                      reg.status === "FINALIZED"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {reg.status}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <Button size="sm" variant="ghost" className="text-xs">
                    {reg.status === "FINALIZED" ? "View Register" : "Mark Attendance"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MyMarksSection({ schoolId }: { schoolId: string }) {
  const { data: assessments, isLoading, error } = useQuery({
    queryKey: ["teacher-assessments", schoolId],
    queryFn: () => getTeacherAssessments(schoolId),
    enabled: !!schoolId,
  });

  if (isLoading) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">Marks Entry</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <LoadingState message="Loading assessments..." />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">Marks Entry</h3>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <ErrorState message={error instanceof Error ? error.message : "Failed to load assessments"} />
        </div>
      </section>
    );
  }

  if (!assessments || assessments.length === 0) {
    return (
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
            description="Assessments created for your assigned classes and subjects will appear here."
            title="No marks to enter"
          />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">Marks Entry</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {assessments.length} assessment{assessments.length !== 1 ? "s" : ""} available for grading
        </p>
      </div>

      <div className="rounded-lg border bg-card p-6 shadow-xs overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-left py-3 px-4 font-semibold">Assessment Title</th>
              <th className="text-left py-3 px-4 font-semibold">Class</th>
              <th className="text-left py-3 px-4 font-semibold">Subject</th>
              <th className="text-left py-3 px-4 font-semibold">Status</th>
              <th className="text-left py-3 px-4 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {assessments.map((a) => (
              <tr key={a.id} className="border-b hover:bg-muted/50">
                <td className="py-3 px-4 font-medium">{a.title}</td>
                <td className="py-3 px-4">{a.className}</td>
                <td className="py-3 px-4">{a.subjectName}</td>
                <td className="py-3 px-4">
                  <span className="inline-block px-2 py-1 rounded text-xs bg-slate-100 text-slate-800">
                    {a.status}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <Button size="sm" variant="default" className="text-xs">
                    Enter Marks
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
