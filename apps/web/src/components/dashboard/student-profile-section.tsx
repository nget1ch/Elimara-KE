import { StudentStatusBadge } from "@/components/students/student-status-badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { Student, StudentPlacement } from "@/pages/students-page";

type StudentProfileRecord = Pick<
  Student,
  | "admissionNumber"
  | "admissionYearId"
  | "createdAt"
  | "dateOfBirth"
  | "familyName"
  | "givenName"
  | "middleName"
  | "status"
>;

type StudentPlacementRecord = Pick<
  StudentPlacement,
  "academicYearId" | "classId" | "endedAt" | "startedAt" | "streamId"
>;

function ProfileGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 space-y-3 rounded-lg border p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{value}</dd>
    </div>
  );
}

export function StudentProfileSection({
  student,
  placements,
}: {
  student: StudentProfileRecord | null;
  placements: readonly StudentPlacementRecord[] | null;
}) {
  return (
    <section
      aria-labelledby="student-profile-heading"
      className="min-w-0 sm:col-span-2 xl:col-span-3"
    >
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="student-profile-heading">
            Profile
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Personal details appear only when supplied in an approved student-scoped response.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <ProfileGroup title="Personal information">
              {student ? (
                <dl className="grid gap-3">
                  <ProfileField
                    label="Name"
                    value={[student.givenName, student.middleName, student.familyName]
                      .filter(Boolean)
                      .join(" ")}
                  />
                  <ProfileField
                    label="Date of birth"
                    value={student.dateOfBirth ?? "Not recorded"}
                  />
                </dl>
              ) : (
                <p className="text-sm leading-6 text-muted-foreground">
                  Unavailable: authenticated student identity and self-service profile access are
                  not defined. This is not an empty profile.
                </p>
              )}
            </ProfileGroup>

            <ProfileGroup title="Enrollment information">
              {student ? (
                <>
                  <dl className="grid gap-3">
                    <ProfileField label="Admission number" value={student.admissionNumber} />
                    <ProfileField
                      label="Profile record created"
                      value={new Date(student.createdAt).toLocaleDateString()}
                    />
                    <div className="min-w-0 space-y-1">
                      <dt className="text-xs font-medium text-muted-foreground">Status</dt>
                      <dd>
                        <StudentStatusBadge status={student.status} />
                      </dd>
                    </div>
                  </dl>
                  <p className="text-sm leading-6 text-muted-foreground">
                    Admission year name unavailable; the supplied profile includes only a record
                    identifier.
                  </p>
                </>
              ) : (
                <p className="text-sm leading-6 text-muted-foreground">
                  Unavailable until an authenticated student profile is authorized.
                </p>
              )}
            </ProfileGroup>

            <ProfileGroup title="Class or stream placement">
              {placements === null ? (
                <p className="text-sm leading-6 text-muted-foreground">
                  Unavailable: no student-scoped placement data is provided. School-wide class
                  configuration is not used as enrollment.
                </p>
              ) : placements.length === 0 ? (
                <p className="text-sm leading-6 text-muted-foreground">
                  The authorized student placement query returned no records.
                </p>
              ) : (
                <ul className="space-y-3">
                  {placements.map((placement) => (
                    <li
                      aria-label={placement.endedAt ? "Previous placement" : "Current placement"}
                      className="rounded-md bg-muted/30 p-3"
                      key={`${placement.academicYearId}-${placement.classId}-${placement.startedAt}`}
                    >
                      <dl className="grid gap-3">
                        <ProfileField label="Placement started" value={placement.startedAt} />
                        {placement.endedAt && (
                          <ProfileField label="Placement ended" value={placement.endedAt} />
                        )}
                      </dl>
                      <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        Class and stream names are unavailable; the supplied placement contains only
                        record identifiers.
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </ProfileGroup>

            <ProfileGroup title="Guardian and contact information">
              <p className="text-sm leading-6 text-muted-foreground">
                Unavailable: guardian relationship and contact details are not shown without an
                approved student self-service authorization contract.
              </p>
            </ProfileGroup>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
