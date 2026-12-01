import { Award, ClipboardList } from "lucide-react";
import type { StudentReportCardPresentation } from "@/components/dashboard/student-results-section";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type ParentChildResultsData = {
  childKey: string;
  childName: string;
  results:
    | { state: "unavailable" }
    | { state: "available"; reportCards: readonly StudentReportCardPresentation[] };
};

function ChildResultsCard({ child }: { child: ParentChildResultsData }) {
  return (
    <article aria-label={`${child.childName} results`} className="min-w-0 rounded-lg border p-4">
      <h3 className="break-words font-semibold">{child.childName}</h3>
      {child.results.state === "unavailable" ? (
        <div className="mt-3 rounded-md border border-dashed p-4">
          <h4 className="text-sm font-medium">Results unavailable</h4>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Published results are unavailable without an authorized guardian-linked response for
            this child. School-wide marks and unpublished results are not shown.
          </p>
        </div>
      ) : child.results.reportCards.length === 0 ? (
        <div className="mt-3 rounded-md border border-dashed p-4">
          <h4 className="text-sm font-medium">No published report cards available</h4>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            The authorized response returned no published report cards for this child. This does not
            establish whether assessments remain unpublished.
          </p>
        </div>
      ) : (
        <div className="mt-3 grid min-w-0 gap-3">
          {child.results.reportCards.map((reportCard) => (
            <section
              aria-label={`${reportCard.academicYear}, ${reportCard.term}`}
              className="min-w-0 rounded-md border p-3"
              key={reportCard.id}
            >
              <h4 className="break-words text-sm font-semibold">
                {reportCard.academicYear} · {reportCard.term}
              </h4>
              {reportCard.results.length === 0 ? (
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  No published result rows were returned for this report card.
                </p>
              ) : (
                <ul className="mt-2 grid min-w-0 gap-2">
                  {reportCard.results.map((result) => (
                    <li className="min-w-0 rounded-md bg-muted/30 p-3" key={result.assessmentId}>
                      <div className="flex min-w-0 items-start gap-2">
                        <Award
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        />
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold">{result.subjectName}</p>
                          <p className="break-words text-sm text-muted-foreground">
                            {result.assessmentName}
                          </p>
                        </div>
                      </div>
                      <dl className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Date</dt>
                          <dd className="break-words text-sm">{result.date}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Score</dt>
                          <dd className="break-words text-sm">
                            {result.score} / {result.maximumScore}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Percentage</dt>
                          <dd className="break-words text-sm">{result.percentage}%</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-muted-foreground">Grade</dt>
                          <dd className="break-words text-sm">
                            {result.gradeCode} — {result.gradeLabel}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </article>
  );
}

export function ParentChildResultsSection({
  linkedChildren,
}: {
  linkedChildren: readonly ParentChildResultsData[] | null;
}) {
  return (
    <section aria-labelledby="parent-child-results-heading" className="min-w-0">
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="parent-child-results-heading">
            Child examinations and results
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Only published results supplied in an authorized response for a linked child can appear
            here.
          </p>
        </CardHeader>
        <CardContent>
          {linkedChildren === null ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <ClipboardList aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Child results unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Guardian identity, child relationships, and guardian-scoped result access are not
                available. No school-wide marks or unpublished results are shown.
              </p>
            </div>
          ) : linkedChildren.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm leading-6 text-muted-foreground sm:p-5">
              The authorized guardian-linked query returned no children with results to display.
            </p>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              {linkedChildren.map((child) => (
                <ChildResultsCard child={child} key={child.childKey} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
