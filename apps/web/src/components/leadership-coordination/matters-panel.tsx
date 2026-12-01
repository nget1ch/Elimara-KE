import { useState } from "react";
import { RequestError } from "@/components/api/request-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type Matter,
  type Member,
  useLeadershipList,
  useLeadershipMutation,
  useLeadershipRecord,
} from "@/lib/api/leadership";
import {
  day,
  InputField,
  MutationError,
  Section,
  SelectField,
  StatusBadge,
  TextField,
  Timeline,
} from "./shared";

function RaiseMatterForm({ onRaised }: { onRaised: (id: string) => void }) {
  const recipients = useLeadershipRecord<Member[]>("/matters/recipients");
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const raise = useLeadershipMutation<
    { subject: string; body: string; addressedToMembershipId: string },
    Matter
  >("POST", () => "/matters");

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-3 p-4">
        <h3 className="text-base font-semibold">Raise a matter</h3>
        {recipients.isError ? (
          <RequestError error={recipients.error} />
        ) : (recipients.data ?? []).length === 0 && !recipients.isPending ? (
          <p className="text-sm text-muted-foreground">
            Nobody in this school can currently receive matters.
          </p>
        ) : (
          <>
            <SelectField
              label="Raise with"
              onChange={setRecipient}
              options={(recipients.data ?? []).map((member) => ({
                value: member.membershipId,
                label: member.name,
              }))}
              placeholder="Choose a person"
              value={recipient}
            />
            <InputField label="Subject" maxLength={160} onChange={setSubject} value={subject} />
            <TextField
              hint="Do not include student names, safeguarding or disciplinary details, or staff HR details."
              label="Message"
              maxLength={2000}
              onChange={setBody}
              value={body}
            />
            <MutationError error={raise.error} />
            <Button
              disabled={raise.isPending || !recipient || !subject.trim() || !body.trim()}
              onClick={() =>
                raise.mutate(
                  {
                    subject: subject.trim(),
                    body: body.trim(),
                    addressedToMembershipId: recipient,
                  },
                  {
                    onSuccess: (matter) => {
                      setSubject("");
                      setBody("");
                      onRaised(matter.id);
                    },
                  },
                )
              }
              type="button"
            >
              Raise matter
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function MatterDetail({ matterId, onClose }: { matterId: string; onClose: () => void }) {
  const matter = useLeadershipRecord<Matter>(`/matters/${matterId}`);
  const [body, setBody] = useState("");
  const [close, setClose] = useState(false);
  const reply = useLeadershipMutation<{ body: string; close: boolean }, Matter>(
    "POST",
    () => `/matters/${matterId}/entries`,
  );

  if (matter.isError) return <RequestError error={matter.error} />;
  if (matter.isPending) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading matter...
      </p>
    );
  }
  const data = matter.data;
  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{data.subject}</h3>
          <StatusBadge status={data.status} />
          <Button className="ml-auto" onClick={onClose} size="sm" type="button" variant="ghost">
            Back to matters
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Raised by {data.raisedBy.name} with {data.addressedTo.name} on {day(data.createdAt)}
        </p>
        <Timeline
          items={(data.entries ?? []).map((entry) => ({
            id: entry.id,
            heading: `${entry.author.name}${entry.closesMatter ? " (closed the matter)" : ""}`,
            body: entry.body,
            at: entry.createdAt,
          }))}
          label="Messages"
        />
        {data.status !== "CLOSED" && (
          <div className="space-y-2">
            <TextField label="Reply" maxLength={2000} onChange={setBody} value={body} />
            {data.viewerIsAddressee && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  checked={close}
                  onChange={(event) => setClose(event.target.checked)}
                  type="checkbox"
                />
                Close this matter with this reply
              </label>
            )}
            <Button
              disabled={reply.isPending || !body.trim()}
              onClick={() =>
                reply.mutate(
                  { body: body.trim(), close: data.viewerIsAddressee && close },
                  {
                    onSuccess: () => {
                      setBody("");
                      setClose(false);
                    },
                  },
                )
              }
              type="button"
            >
              Send reply
            </Button>
          </div>
        )}
        <MutationError error={reply.error} />
      </CardContent>
    </Card>
  );
}

export function MattersPanel({ canRaise }: { canRaise: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useLeadershipList<Matter>("/matters", {}, true);
  if (openId) return <MatterDetail matterId={openId} onClose={() => setOpenId(null)} />;
  const items = list.data?.data ?? [];
  return (
    <div className="space-y-6">
      {canRaise && <RaiseMatterForm onRaised={setOpenId} />}
      <Section title="Your matters">
        {list.isError ? (
          <RequestError error={list.error} />
        ) : list.isPending ? (
          <p className="text-sm text-muted-foreground" role="status">
            Loading matters...
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No matter has been raised with you or by you.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {items.map((matter) => (
              <li className="flex flex-wrap items-center gap-3 p-3 text-sm" key={matter.id}>
                <span className="font-medium">{matter.subject}</span>
                <span className="text-muted-foreground">
                  {matter.viewerIsRaiser
                    ? `with ${matter.addressedTo.name}`
                    : `from ${matter.raisedBy.name}`}
                </span>
                <StatusBadge status={matter.status} />
                <Button
                  aria-label={`Open matter ${matter.subject}`}
                  className="ml-auto"
                  onClick={() => setOpenId(matter.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Open
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
