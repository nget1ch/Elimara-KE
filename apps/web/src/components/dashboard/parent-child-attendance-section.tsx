import { CalendarDays, ClipboardCheck } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type ParentChildAttendanceRecord = {
  key: string;
  date: string;
  status: string;
  arrivalAt?: string | null;
  departureAt?: string | null;
};

export type ParentChildAttendanceData = {
  childKey: string;
  childName: string;
  attendance:
    | { state: "unavailable" }
    | {
        state: "available";
        summary: readonly { label: string; value: string }[] | null;
        records: readonly ParentChildAttendanceRecord[];
      };
};

function ChildAttendanceCard({ child }: { child: ParentChildAttendanceData }) {
  return (
    <article aria-label={`${child.childName} attendance`} className="min-w-0 rounded-lg border p-4">
      <h3 className="break-words font-semibold">{child.childName}</h3>
      {child.attendance.state === "unavailable" ? (
        <div className="mt-3 rounded-md border border-dashed p-4">
          <h4 className="text-sm font-medium">Attendance unavailable</h4>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Attendance for this child is unavailable without an authorized guardian-linked
            attendance response. This is not an empty attendance history.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid min-w-0 gap-4">
          <section aria-label={`${child.childName} attendance summary`}>
            <h4 className="text-sm font-semibold">Summary</h4>
            {child.attendance.summary === null ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                No authorized summary values were supplied.
              </p>
            ) : child.attendance.summary.length === 0 ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                The authorized response contained no summary values.
              </p>
            ) : (
              <dl className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
                {child.attendance.summary.map(({ label, value }) => (
                  <div className="min-w-0 rounded-md bg-muted/30 p-3" key={label}>
                    <dt className="break-words text-xs font-medium text-muted-foreground">
                      {label}
                    </dt>
                    <dd className="mt-1 break-words text-sm font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <section aria-label={`${child.childName} attendance history`}>
            <h4 className="text-sm font-semibold">History</h4>
            {child.attendance.records.length === 0 ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                The authorized attendance response contains no history records.
              </p>
            ) : (
              <ul className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
                {child.attendance.records.map((record) => (
                  <li className="min-w-0 rounded-md border p-3" key={record.key}>
                    <dl className="grid gap-2">
                      <div className="flex items-start gap-2">
                        <CalendarDays
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        />
                        <div className="min-w-0">
                          <dt className="text-xs font-medium text-muted-foreground">Date</dt>
                          <dd className="break-words text-sm">{record.date}</dd>
                        </div>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">Status</dt>
                        <dd className="break-words text-sm">{record.status}</dd>
                      </div>
                      {record.arrivalAt && (
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Arrival</dt>
                          <dd className="text-sm">{record.arrivalAt}</dd>
                        </div>
                      )}
                      {record.departureAt && (
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Departure</dt>
                          <dd className="text-sm">{record.departureAt}</dd>
                        </div>
                      )}
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </article>
  );
}

export function ParentChildAttendanceSection({
  linkedChildren,
}: {
  linkedChildren: readonly ParentChildAttendanceData[] | null;
}) {
  return (
    <section aria-labelledby="parent-child-attendance-heading" className="min-w-0">
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="parent-child-attendance-heading">
            Child attendance
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Attendance is shown only when supplied in an authorized response associated with a
            linked child.
          </p>
        </CardHeader>
        <CardContent>
          {linkedChildren === null ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <ClipboardCheck aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Child attendance unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Guardian identity, child relationships, and guardian-scoped attendance access are
                not available. School-wide registers are not shown; this is not an empty history.
              </p>
            </div>
          ) : linkedChildren.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm leading-6 text-muted-foreground sm:p-5">
              The authorized guardian-linked query returned no children with attendance to display.
            </p>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              {linkedChildren.map((child) => (
                <ChildAttendanceCard child={child} key={child.childKey} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
