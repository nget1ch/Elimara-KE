import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type ParentChildAcademicOverview = {
  key: string;
  displayName: string;
  className?: string | null;
  streamName?: string | null;
  academicYearName?: string | null;
  enrollmentStatus?: string | null;
  subjects?: readonly string[] | null;
};

function ChildOverviewCard({ child }: { child: ParentChildAcademicOverview }) {
  return (
    <article aria-label={`Child profile: ${child.displayName}`} className="min-w-0">
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h3 className="break-words text-base font-semibold leading-6 tracking-tight">
            {child.displayName}
          </h3>
        </CardHeader>
        <CardContent className="space-y-4">
          <section aria-label={`${child.displayName} academic placement`}>
            <h4 className="text-sm font-semibold">Academic placement</h4>
            <dl className="mt-2 grid gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted-foreground">Class</dt>
                <dd className="break-words text-sm">
                  {child.className ?? "Not provided in the authorized overview"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted-foreground">Stream</dt>
                <dd className="break-words text-sm">
                  {child.streamName ?? "Not provided in the authorized overview"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted-foreground">Academic year</dt>
                <dd className="break-words text-sm">
                  {child.academicYearName ?? "Not provided in the authorized overview"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-muted-foreground">Enrollment status</dt>
                <dd className="break-words text-sm">
                  {child.enrollmentStatus ?? "Not provided in the authorized overview"}
                </dd>
              </div>
            </dl>
          </section>

          <section aria-label={`${child.displayName} subjects`}>
            <h4 className="text-sm font-semibold">Subjects</h4>
            {child.subjects == null ? (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Subject information was not provided in the authorized overview.
              </p>
            ) : child.subjects.length === 0 ? (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                No subject information was returned in the authorized overview.
              </p>
            ) : (
              <ul className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
                {child.subjects.map((subject) => (
                  <li className="break-words rounded-md border px-3 py-2 text-sm" key={subject}>
                    {subject}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardContent>
      </Card>
    </article>
  );
}

export function ParentChildAcademicOverviewSection({
  linkedChildren,
}: {
  linkedChildren: readonly ParentChildAcademicOverview[] | null;
}) {
  return (
    <section aria-labelledby="parent-child-academic-overview-heading" className="min-w-0">
      <Card className="shadow-none">
        <CardHeader>
          <h2
            className="text-lg font-semibold tracking-tight"
            id="parent-child-academic-overview-heading"
          >
            Child profiles and academic overview
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Child details appear only when supplied in an authorized guardian-linked response.
          </p>
        </CardHeader>
        <CardContent>
          {linkedChildren === null ? (
            <div className="rounded-lg border border-dashed p-4 sm:p-5">
              <h3 className="font-medium">Linked children unavailable</h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Authenticated guardian identity and server-authorized child relationships are not
                available. School-wide student records are not used to infer a parent's children;
                this is not an empty linked-child list.
              </p>
            </div>
          ) : linkedChildren.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm leading-6 text-muted-foreground sm:p-5">
              The authorized guardian-linked query returned no children.
            </p>
          ) : (
            <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {linkedChildren.map((child) => (
                <ChildOverviewCard child={child} key={child.key} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
