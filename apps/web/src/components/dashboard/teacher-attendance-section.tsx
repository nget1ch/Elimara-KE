import { ClipboardCheck, ClipboardList } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type TeacherAttendanceRegisterPresentation = {
  id: string;
  title: string;
  date: string;
  status: "OPEN" | "FINALIZED";
};

export type TeacherAttendancePresentation =
  | { state: "unavailable" }
  | {
      state: "available";
      registers: readonly TeacherAttendanceRegisterPresentation[];
    };

export function TeacherAttendanceSection({
  attendance,
}: {
  attendance: TeacherAttendancePresentation;
}) {
  return (
    <section aria-labelledby="teacher-attendance-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="teacher-attendance-heading">
          Attendance
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Attendance information is shown here only when it is scoped to the authenticated teacher.
        </p>
      </div>
      {attendance.state === "unavailable" ? (
        <Card className="border-dashed bg-muted/20 shadow-none">
          <CardContent className="flex min-h-36 flex-col items-center justify-center px-5 py-7 text-center">
            <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm">
              <ClipboardCheck aria-hidden="true" className="size-[18px]" />
            </span>
            <h3 className="text-sm font-semibold">Teacher attendance unavailable</h3>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
              Teacher-scoped attendance access and roster data are pending an approved identity and
              assignment contract. School-wide registers and student rosters are not used here.
            </p>
          </CardContent>
        </Card>
      ) : attendance.registers.length === 0 ? (
        <Card className="border-dashed bg-muted/20 shadow-none">
          <CardContent className="flex min-h-36 flex-col items-center justify-center px-5 py-7 text-center">
            <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm">
              <ClipboardList aria-hidden="true" className="size-[18px]" />
            </span>
            <h3 className="text-sm font-semibold">No teacher-scoped attendance registers</h3>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
              The authorized teacher attendance query completed successfully and returned no
              registers.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {attendance.registers.map((register) => (
            <Card className="shadow-none" key={register.id}>
              <CardHeader className="flex-row items-start justify-between gap-3 p-4 sm:p-5">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">{register.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{register.date}</p>
                </div>
                <Badge variant={register.status === "OPEN" ? "secondary" : "outline"}>
                  {register.status === "OPEN" ? "Open" : "Finalized"}
                </Badge>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
