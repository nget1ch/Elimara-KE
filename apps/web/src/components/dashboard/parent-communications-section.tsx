import { Bell } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function ParentCommunicationsSection() {
  return (
    <section aria-labelledby="parent-communications-heading" className="min-w-0">
      <Card className="shadow-none">
        <CardHeader>
          <h2 className="text-lg font-semibold tracking-tight" id="parent-communications-heading">
            School communications
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            This section does not imply a parent inbox, child-targeted messages, or a delivery
            channel.
          </p>
        </CardHeader>
        <CardContent>
          <div className="flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 py-6 text-center">
            <Bell aria-hidden="true" className="mb-3 size-5 text-muted-foreground" />
            <h3 className="text-sm font-semibold">School communications unavailable</h3>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
              The communications contract remains a proposal, and guardian identity, child
              targeting, and access are unresolved. No inbox, unread count, message, announcement,
              or delivery status is shown.
            </p>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
