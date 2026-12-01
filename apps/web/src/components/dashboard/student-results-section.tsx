import { Award, ClipboardList } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type StudentPublishedResultPresentation = {
  assessmentId: string;
  assessmentName: string;
  subjectName: string;
  date: string;
  score: string;
  maximumScore: string;
  percentage: string;
  gradeCode: string;
  gradeLabel: string;
};

export type StudentReportCardPresentation = {
  id: string;
  academicYear: string;
  term: string;
  results: readonly StudentPublishedResultPresentation[];
};

export type StudentResultsPresentation =
  | { state: "unavailable" }
  | { state: "available"; reportCards: readonly StudentReportCardPresentation[] };

function PublishedReportCard({ reportCard }: { reportCard: StudentReportCardPresentation }) {
  return (
    <article aria-label={`Published results, ${reportCard.academicYear}, ${reportCard.term}`}>
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h3 className="text-base font-semibold leading-6 tracking-tight">
            {reportCard.academicYear} · {reportCard.term}
          </h3>
          <p className="text-sm text-muted-foreground">Published report card</p>
        </CardHeader>
        <CardContent>
          {reportCard.results.length === 0 ? (
            <p className="text-sm leading-6 text-muted-foreground">
              No published result rows were returned for this report card. This does not show
              whether other assessments remain unpublished.
            </p>
          ) : (
            <ul className="grid min-w-0 gap-3 md:grid-cols-2">
              {reportCard.results.map((result) => (
                <li className="min-w-0 rounded-lg border p-3" key={result.assessmentId}>
                  <div className="flex min-w-0 items-start gap-2">
                    <Award
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    />
                    <div className="min-w-0">
                      <h4 className="break-words text-sm font-semibold">{result.subjectName}</h4>
                      <p className="break-words text-sm text-muted-foreground">
                        {result.assessmentName}
                      </p>
                    </div>
                  </div>
                  <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1">
                      <dt className="text-xs font-medium text-muted-foreground">Date</dt>
                      <dd className="break-words text-sm">{result.date}</dd>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <dt className="text-xs font-medium text-muted-foreground">Score</dt>
                      <dd className="break-words text-sm">
                        {result.score} / {result.maximumScore}
                      </dd>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <dt className="text-xs font-medium text-muted-foreground">Percentage</dt>
                      <dd className="break-words text-sm">{result.percentage}%</dd>
                    </div>
                    <div className="min-w-0 space-y-1">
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
        </CardContent>
      </Card>
    </article>
  );
}

export function StudentResultsSection({ results }: { results: StudentResultsPresentation }) {
  return (
    <section
      aria-labelledby="student-results-heading"
      className="min-w-0 sm:col-span-2 xl:col-span-3"
    >
      <Card className="h-full shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="student-results-heading">
            Results
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Only published results supplied through an approved student-scoped response can appear
            here. No school assessment roster is used.
          </p>
        </CardHeader>
        <CardContent>
          {results.state === "unavailable" ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <ClipboardList aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Personal results unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Authenticated-student identity and personal result-viewing authorization are not
                available. Unpublished marks and school-wide results are not exposed here; this is
                not an empty result history.
              </p>
            </div>
          ) : results.reportCards.length === 0 ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <ClipboardList aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">No published report cards available</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                The authorized student result query returned no published report cards. This does
                not indicate whether any assessments remain unpublished.
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              {results.reportCards.map((reportCard) => (
                <PublishedReportCard key={reportCard.id} reportCard={reportCard} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
