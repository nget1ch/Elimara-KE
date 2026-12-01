import { CalendarClock, Clock3, MapPin, UserRound } from "lucide-react";
import type { StudentTimetableLessonPresentation } from "@/components/dashboard/student-timetable-section";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export type ParentChildTimetableData = {
  childKey: string;
  childName: string;
  timetable:
    | { state: "unavailable" }
    | { state: "available"; lessons: readonly StudentTimetableLessonPresentation[] };
};

const weekdays = [
  { key: "MONDAY", label: "Monday" },
  { key: "TUESDAY", label: "Tuesday" },
  { key: "WEDNESDAY", label: "Wednesday" },
  { key: "THURSDAY", label: "Thursday" },
  { key: "FRIDAY", label: "Friday" },
  { key: "SATURDAY", label: "Saturday" },
  { key: "SUNDAY", label: "Sunday" },
] as const;

function ChildTimetableCard({ child }: { child: ParentChildTimetableData }) {
  const groupedLessons =
    child.timetable.state === "available"
      ? child.timetable.lessons.reduce(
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
          } as Record<
            StudentTimetableLessonPresentation["weekday"],
            StudentTimetableLessonPresentation[]
          >,
        )
      : null;

  return (
    <article aria-label={`${child.childName} timetable`} className="min-w-0 rounded-lg border p-4">
      <h3 className="break-words font-semibold">{child.childName}</h3>
      {child.timetable.state === "unavailable" ? (
        <div className="mt-3 rounded-md border border-dashed p-4">
          <h4 className="text-sm font-medium">Timetable unavailable</h4>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            A personal schedule is not available without an authorized guardian-linked timetable.
            The school-wide timetable is not shown as this child&apos;s schedule; this is not an
            empty timetable.
          </p>
        </div>
      ) : child.timetable.lessons.length === 0 ? (
        <div className="mt-3 rounded-md border border-dashed p-4">
          <h4 className="text-sm font-medium">No scheduled lessons</h4>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            The authorized timetable for this child contains no scheduled lessons.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
          {weekdays
            .filter(({ key }) => groupedLessons?.[key].length)
            .map(({ key, label }) => (
              <section aria-label={`${child.childName} ${label}`} className="min-w-0" key={key}>
                <h4 className="mb-2 text-sm font-semibold">{label}</h4>
                <ul className="grid min-w-0 gap-2">
                  {[...(groupedLessons?.[key] ?? [])]
                    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
                    .map((lesson) => (
                      <li className="min-w-0 rounded-md border p-3" key={lesson.id}>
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
                        <p className="mt-2 break-words text-sm font-semibold">
                          {lesson.subjectName}
                        </p>
                        {lesson.teacherName && (
                          <p className="mt-1 flex min-w-0 items-center gap-1 break-words text-xs text-muted-foreground">
                            <UserRound aria-hidden="true" className="size-3.5 shrink-0" />
                            {lesson.teacherName}
                          </p>
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </article>
  );
}

export function ParentChildTimetableSection({
  linkedChildren,
}: {
  linkedChildren: readonly ParentChildTimetableData[] | null;
}) {
  return (
    <section aria-labelledby="parent-child-timetable-heading" className="min-w-0">
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="parent-child-timetable-heading">
            Child timetable
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Personal lessons appear only when supplied in an authorized response for that linked
            child.
          </p>
        </CardHeader>
        <CardContent>
          {linkedChildren === null ? (
            <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
              <CalendarClock aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Child timetable unavailable</h3>
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                Guardian identity, child relationships, and guardian-scoped timetable access are not
                available. No school-wide lessons are presented as a personal schedule.
              </p>
            </div>
          ) : linkedChildren.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm leading-6 text-muted-foreground sm:p-5">
              The authorized guardian-linked query returned no children with a timetable to display.
            </p>
          ) : (
            <div className="grid min-w-0 gap-4 xl:grid-cols-2">
              {linkedChildren.map((child) => (
                <ChildTimetableCard child={child} key={child.childKey} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
