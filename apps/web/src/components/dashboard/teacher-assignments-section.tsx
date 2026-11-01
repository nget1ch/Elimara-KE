import { BookOpen, type LucideIcon, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type TeacherClassAssignmentPresentation = {
  id: string;
  className: string;
  streamName?: string | null;
};

export type TeacherSubjectAssignmentPresentation = {
  id: string;
  className: string;
  subjectName: string;
};

function AssignmentPanel<T extends { id: string }>({
  title,
  icon: PanelIcon,
  assignments,
  unavailableMessage,
  renderAssignment,
}: {
  title: "Classes" | "Subjects";
  icon: LucideIcon;
  assignments: readonly T[] | null;
  unavailableMessage: string;
  renderAssignment(assignment: T): ReactNode;
}) {
  return (
    <section aria-labelledby={`teacher-${title.toLowerCase()}-heading`}>
      <Card className="h-full shadow-none">
        <CardHeader className="flex-row items-center gap-3 space-y-0 p-4 sm:p-5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <PanelIcon aria-hidden="true" className="size-4" />
          </span>
          <h3
            className="text-base font-semibold leading-none tracking-tight"
            id={`teacher-${title.toLowerCase()}-heading`}
          >
            {title}
          </h3>
        </CardHeader>
        <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
          {assignments === null ? (
            <p className="rounded-lg border border-dashed bg-muted/20 p-4 text-sm leading-6 text-muted-foreground">
              {unavailableMessage}
            </p>
          ) : assignments.length === 0 ? (
            <p className="rounded-lg border border-dashed bg-muted/20 p-4 text-sm leading-6 text-muted-foreground">
              No teacher-scoped {title.toLowerCase()} are available to display.
            </p>
          ) : (
            <ul className="space-y-2">
              {assignments.map((assignment) => (
                <li className="rounded-lg border bg-background p-3 text-sm" key={assignment.id}>
                  {renderAssignment(assignment)}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

export function TeacherAssignmentsSection({
  classes,
  subjects,
}: {
  classes: readonly TeacherClassAssignmentPresentation[] | null;
  subjects: readonly TeacherSubjectAssignmentPresentation[] | null;
}) {
  return (
    <section aria-labelledby="teacher-assignments-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="teacher-assignments-heading">
          Classes and subjects
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Teaching assignments will appear here only when verified teacher-scoped data is available.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <AssignmentPanel
          title="Classes"
          icon={UsersRound}
          assignments={classes}
          unavailableMessage="Class assignments are unavailable until an approved teacher identity and assignment scope are provided by the server."
          renderAssignment={(assignment) => (
            <div className="min-w-0">
              <p className="break-words font-medium">{assignment.className}</p>
              {assignment.streamName && (
                <p className="mt-1 break-words text-xs text-muted-foreground">
                  Teaching group: {assignment.streamName}
                </p>
              )}
            </div>
          )}
        />
        <AssignmentPanel
          title="Subjects"
          icon={BookOpen}
          assignments={subjects}
          unavailableMessage="Subject assignments are unavailable until an approved teacher identity and class-subject scope are provided by the server."
          renderAssignment={(assignment) => (
            <div className="min-w-0">
              <p className="break-words font-medium">{assignment.subjectName}</p>
              <p className="mt-1 break-words text-xs text-muted-foreground">
                {assignment.className}
              </p>
            </div>
          )}
        />
      </div>
    </section>
  );
}
