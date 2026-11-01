import { BookOpenCheck, CheckCheck, FilePenLine, LockKeyhole, Send } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

const workflows = [
  {
    title: "Assessment viewing",
    description:
      "School assessment records are not shown as teacher-assigned work. An approved teacher-scoped read contract is required.",
    icon: BookOpenCheck,
  },
  {
    title: "Marks entry",
    description:
      "Entry requires a verified teacher identity, an active assignment to the exact class-subject, and server authorization.",
    icon: FilePenLine,
  },
  {
    title: "Corrections",
    description:
      "Correcting or reopening results requires the separately authorized results.correct permission and an audited server workflow.",
    icon: LockKeyhole,
  },
  {
    title: "Moderation",
    description:
      "Moderation submission requires results.moderate and an authorized workflow; it is not available here.",
    icon: CheckCheck,
  },
  {
    title: "Finalization",
    description:
      "Finalizing moderated results requires results.finalize and server validation that every eligible mark is complete.",
    icon: LockKeyhole,
  },
  {
    title: "Publication",
    description:
      "Publishing results is a separate school-authorized action and is not exposed in the teacher integration dashboard.",
    icon: Send,
  },
] as const;

export function TeacherAssessmentsSection() {
  return (
    <section aria-labelledby="teacher-assessments-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="teacher-assessments-heading">
          Assessments and marks
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Assessment data and actions remain unavailable until teacher-specific scope and action
          permissions are approved and enforced by the server.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {workflows.map(({ title, description, icon: WorkflowIcon }) => (
          <li key={title}>
            <Card className="h-full border-dashed bg-muted/20 shadow-none">
              <CardHeader className="flex-row items-start gap-3 p-4 sm:p-5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground shadow-sm">
                  <WorkflowIcon aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  Unavailable — approval required
                </p>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
