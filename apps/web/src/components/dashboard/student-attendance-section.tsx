import { CalendarDays, ClipboardCheck } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type StudentAttendanceRecordPresentation = {
  id: string;
  date: string;
  status: "PRESENT" | "ABSENT" | "LATE" | "EARLY_DEPARTURE";
  arrivalAt?: string | null;
  departureAt?: string | null;
};

export type StudentAttendancePresentation =
  | { state: "unavailable" }
  | {
      state: "available";
      summary: readonly { label: string; value: string }[] | null;
      records: readonly StudentAttendanceRecordPresentation[];
    };

function AttendanceSummary({
  summary,
}: {
  summary: readonly { label: string; value: string }[] | null;
}) {
  return (
    <section aria-label="Personal attendance summary" className="min-w-0 space-y-3">
      <h3 className="text-sm font-semibold">Summary</h3>
      {summary === null ? (
        <p className="text-sm leading-6 text-muted-foreground">
          Personal summary information is unavailable until an approved student-scoped summary
          contract is provided.
        </p>
      ) : summary.length === 0 ? (
        <p className="text-sm leading-6 text-muted-foreground">
          No summary values were supplied for this student.
        </p>
      ) : (
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {summary.map(({ label, value }) => (
            <div className="min-w-0 rounded-lg border p-3" key={label}>
              <dt className="break-words text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-words text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function AttendanceHistory({
  records,
}: {
  records: readonly StudentAttendanceRecordPresentation[];
}) {
  return (
    <section aria-label="Personal attendance history" className="min-w-0 space-y-3">
      <h3 className="text-sm font-semibold">History</h3>
      {records.length === 0 ? (
        <p className="text-sm leading-6 text-muted-foreground">
          The authorized student attendance query returned no records.
        </p>
      ) : (
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {records.map((record) => (
            <li className="min-w-0 rounded-lg border p-3" key={record.id}>
              <dl className="grid gap-3">
                <div className="flex items-start gap-2">
                  <CalendarDays
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Date</dt>
                    <dd className="break-words text-sm font-medium">{record.date}</dd>
                  </div>
                </div>
                <div className="min-w-0 space-y-1">
                  <dt className="text-xs font-medium text-muted-foreground">Status</dt>
                  <dd className="break-words text-sm font-medium">
                    {record.status.replaceAll("_", " ")}
                  </dd>
                </div>
                {record.arrivalAt && (
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Arrival</dt>
                    <dd className="text-sm font-medium">{record.arrivalAt}</dd>
                  </div>
                )}
                {record.departureAt && (
                  <div className="min-w-0 space-y-1">
                    <dt className="text-xs font-medium text-muted-foreground">Departure</dt>
                    <dd className="text-sm font-medium">{record.departureAt}</dd>
                  </div>
                )}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function StudentAttendanceSection({
  attendance,
}: {
  attendance: StudentAttendancePresentation;
}) {
  return (
    <section
      aria-labelledby="student-attendance-heading"
      className="min-w-0 sm:col-span-2 xl:col-span-3"
    >
      <Card className="h-full shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="student-attendance-heading">
            Attendance
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Personal attendance appears here only when supplied in an approved student-scoped
            response.
          </p>
        </CardHeader>
        <CardContent>
          {attendance.state === "unavailable" ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <ClipboardCheck aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Personal attendance unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Authenticated-student identity and personal attendance authorization are not
                available. School-wide registers are not shown, and this is not an empty attendance
                history.
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 gap-6">
              <AttendanceSummary summary={attendance.summary} />
              <AttendanceHistory records={attendance.records} />
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
