import { CalendarClock, Clock3, MapPin } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type TeacherTimetableWeekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type TeacherTimetableLessonPresentation = {
  id: string;
  weekday: TeacherTimetableWeekday;
  startsAt: string;
  endsAt: string;
  className: string;
  subjectName: string;
  streamName?: string | null;
  roomName?: string | null;
};

const weekdayLabels: Record<TeacherTimetableWeekday, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

export function TeacherTimetableSection({
  lessons,
}: {
  lessons: readonly TeacherTimetableLessonPresentation[] | null;
}) {
  const groupedLessons =
    lessons?.reduce(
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
      } as Record<TeacherTimetableWeekday, TeacherTimetableLessonPresentation[]>,
    ) ?? null;

  return (
    <section aria-labelledby="teacher-timetable-heading" className="space-y-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight" id="teacher-timetable-heading">
          Timetable
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          This schedule will show only lessons assigned to the authenticated teacher.
        </p>
      </div>
      {lessons === null ? (
        <Card className="border-dashed bg-muted/20 shadow-none">
          <CardContent className="flex min-h-36 flex-col items-center justify-center px-5 py-7 text-center">
            <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm">
              <CalendarClock aria-hidden="true" className="size-[18px]" />
            </span>
            <h3 className="text-sm font-semibold">Teacher timetable unavailable</h3>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
              Teacher-scoped timetable data is pending an approved identity and assignment contract.
              The school-wide timetable is not shown as a personal schedule.
            </p>
          </CardContent>
        </Card>
      ) : lessons.length === 0 ? (
        <Card className="border-dashed bg-muted/20 shadow-none">
          <CardContent className="flex min-h-36 flex-col items-center justify-center px-5 py-7 text-center">
            <span className="mb-3 flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm">
              <CalendarClock aria-hidden="true" className="size-[18px]" />
            </span>
            <h3 className="text-sm font-semibold">No teacher-scoped lessons available</h3>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
              No lessons are displayed because no verified teacher timetable entries were provided.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(Object.keys(weekdayLabels) as TeacherTimetableWeekday[])
            .filter((weekday) => groupedLessons?.[weekday].length)
            .map((weekday) => (
              <Card className="shadow-none" key={weekday}>
                <CardHeader className="border-b bg-muted/30 px-4 py-3 sm:px-5">
                  <h3 className="text-sm font-semibold">{weekdayLabels[weekday]}</h3>
                </CardHeader>
                <CardContent className="space-y-2 p-3 sm:p-4">
                  {groupedLessons?.[weekday].map((lesson) => (
                    <article className="rounded-lg border bg-background p-3" key={lesson.id}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex break-words items-center gap-1">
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
                        {lesson.streamName ? ` · ${lesson.streamName}` : ""}
                      </p>
                    </article>
                  ))}
                </CardContent>
              </Card>
            ))}
        </div>
      )}
    </section>
  );
}
