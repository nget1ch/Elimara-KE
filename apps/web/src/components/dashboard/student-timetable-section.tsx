import { CalendarClock, Clock3, MapPin, UserRound } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type StudentTimetableWeekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type StudentTimetableLessonPresentation = {
  id: string;
  weekday: StudentTimetableWeekday;
  startsAt: string;
  endsAt: string;
  subjectName: string;
  className: string;
  teacherName?: string | null;
  roomName?: string | null;
};

const weekdays: readonly { key: StudentTimetableWeekday; label: string }[] = [
  { key: "MONDAY", label: "Monday" },
  { key: "TUESDAY", label: "Tuesday" },
  { key: "WEDNESDAY", label: "Wednesday" },
  { key: "THURSDAY", label: "Thursday" },
  { key: "FRIDAY", label: "Friday" },
  { key: "SATURDAY", label: "Saturday" },
  { key: "SUNDAY", label: "Sunday" },
];

export function StudentTimetableSection({
  lessons,
}: {
  lessons: readonly StudentTimetableLessonPresentation[] | null;
}) {
  const groupedLessons = lessons?.reduce(
    (groups, lesson) => {
      groups[lesson.weekday].push(lesson);
      return groups;
    },
    {
      MONDAY: [],
      TUESDAY: [],
      WEDNESDAY: [],
      THURSDAY: [],
      FRIDAY: [],
      SATURDAY: [],
      SUNDAY: [],
    } as Record<StudentTimetableWeekday, StudentTimetableLessonPresentation[]>,
  );

  return (
    <section
      aria-labelledby="student-timetable-heading"
      className="min-w-0 sm:col-span-2 xl:col-span-3"
    >
      <Card className="h-full shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="student-timetable-heading">
            Timetable
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            A personal schedule will appear here only when supplied in an approved student-scoped
            response.
          </p>
        </CardHeader>
        <CardContent>
          {lessons === null ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <CalendarClock aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Personal timetable unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Student identity and personal timetable authorization are not available. The
                school-wide timetable is not shown as a personal schedule, and this is not an empty
                timetable.
              </p>
            </div>
          ) : lessons.length === 0 ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <CalendarClock aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">No scheduled lessons</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                The authorized student timetable contains no scheduled lessons.
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {weekdays
                .filter(({ key }) => groupedLessons?.[key].length)
                .map(({ key, label }) => (
                  <section aria-label={label} className="min-w-0" key={key}>
                    <Card className="h-full shadow-none">
                      <CardHeader className="border-b bg-muted/30 px-4 py-3 sm:px-5">
                        <h3 className="text-sm font-semibold">{label}</h3>
                      </CardHeader>
                      <CardContent className="space-y-2 p-3 sm:p-4">
                        {[...(groupedLessons?.[key] ?? [])]
                          .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
                          .map((lesson) => (
                            <article
                              className="min-w-0 rounded-lg border bg-background p-3"
                              key={lesson.id}
                            >
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <Clock3 aria-hidden="true" className="size-3.5" />
                                  {lesson.startsAt}–{lesson.endsAt}
                                </span>
                                {lesson.roomName && (
                                  <span className="inline-flex break-words items-center gap-1">
                                    <MapPin aria-hidden="true" className="size-3.5" />
                                    {lesson.roomName}
                                  </span>
                                )}
                              </div>
                              <h4 className="mt-2 break-words text-sm font-semibold">
                                {lesson.subjectName}
                              </h4>
                              <p className="mt-0.5 break-words text-sm text-muted-foreground">
                                {lesson.className}
                              </p>
                              {lesson.teacherName && (
                                <p className="mt-1 flex min-w-0 items-center gap-1 break-words text-xs text-muted-foreground">
                                  <UserRound aria-hidden="true" className="size-3.5 shrink-0" />
                                  {lesson.teacherName}
                                </p>
                              )}
                            </article>
                          ))}
                      </CardContent>
                    </Card>
                  </section>
                ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
