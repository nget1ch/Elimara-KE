import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { AcademicClass, AcademicYear, ClassStream, Subject } from "@/pages/academics-page";
import type { StudentPlacement } from "@/pages/students-page";

export type StudentClassSubjectEnrollment = {
  placement: Pick<
    StudentPlacement,
    "academicYearId" | "classId" | "endedAt" | "id" | "startedAt" | "streamId"
  >;
  academicYear: Pick<AcademicYear, "id" | "name">;
  classRecord: Pick<AcademicClass, "id" | "name">;
  stream: Pick<ClassStream, "id" | "name"> | null;
  subjects: readonly Pick<Subject, "id" | "name">[] | null;
};

function EnrollmentCard({ enrollment }: { enrollment: StudentClassSubjectEnrollment }) {
  const { placement } = enrollment;

  return (
    <article aria-label={`${enrollment.classRecord.name}, ${enrollment.academicYear.name}`}>
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h3 className="text-base font-semibold leading-6 tracking-tight">
            {enrollment.classRecord.name}
          </h3>
          <p className="text-sm leading-6 text-muted-foreground">
            Academic year: {enrollment.academicYear.name}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">Stream</dt>
              <dd className="break-words text-sm font-medium">
                {placement.streamId
                  ? (enrollment.stream?.name ?? "Stream details unavailable")
                  : "No stream recorded"}
              </dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">Enrollment status</dt>
              <dd className="text-sm font-medium">
                {placement.endedAt ? "Previous enrollment" : "Current enrollment"}
              </dd>
            </div>
          </dl>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold">Subjects</h4>
            {enrollment.subjects === null ? (
              <p className="text-sm leading-6 text-muted-foreground">
                Subject information is unavailable until verified student-scoped subject data is
                provided.
              </p>
            ) : enrollment.subjects.length === 0 ? (
              <p className="text-sm leading-6 text-muted-foreground">
                The supplied verified enrollment data has no subjects assigned to this class.
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {enrollment.subjects.map((subject) => (
                  <li className="break-words rounded-md border px-3 py-2 text-sm" key={subject.id}>
                    {subject.name}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>
    </article>
  );
}

export function StudentClassesSubjectsSection({
  enrollments,
}: {
  enrollments: readonly StudentClassSubjectEnrollment[] | null;
}) {
  return (
    <section
      aria-labelledby="student-classes-subjects-heading"
      className="min-w-0 sm:col-span-2 xl:col-span-3"
    >
      <Card className="h-full shadow-none">
        <CardHeader>
          <h2
            className="text-lg font-semibold tracking-tight"
            id="student-classes-subjects-heading"
          >
            Classes and subjects
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Enrollment and subject details appear only when supplied in an approved student-scoped
            response.
          </p>
        </CardHeader>
        <CardContent>
          {enrollments === null ? (
            <p className="text-sm leading-6 text-muted-foreground">
              Unavailable: no server-authorized student enrollment data is provided. School-wide
              class and subject configuration is not used as personal enrollment.
            </p>
          ) : enrollments.length === 0 ? (
            <p className="text-sm leading-6 text-muted-foreground">
              The supplied verified student data contains no enrollment records.
            </p>
          ) : (
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              {enrollments.map((enrollment) => (
                <EnrollmentCard enrollment={enrollment} key={enrollment.placement.id} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
