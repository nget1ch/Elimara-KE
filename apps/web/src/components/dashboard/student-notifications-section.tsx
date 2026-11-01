import { Bell } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function StudentNotificationsSection() {
  return (
    <section
      aria-labelledby="student-notifications-heading"
      className="min-w-0 sm:col-span-2 xl:col-span-3"
    >
      <Card className="h-full shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="student-notifications-heading">
            Notifications and announcements
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            This section does not imply an available personal inbox or delivery channel.
          </p>
        </CardHeader>
        <CardContent>
          <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
            <Bell aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Student notifications unavailable</h3>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
              The notifications API remains a proposal, and student targeting and access are
              unresolved. No inbox, unread count, announcement, or delivery status is shown.
            </p>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
