import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";
import { useSchoolData } from "@/lib/api/school-data";

type Setting = {
  absentDaysThreshold: number;
  windowSchoolDays: number;
  isDefault: boolean;
  updatedAt: string | null;
};

/**
 * TD-9 Stage 3a: the school's repeated-absence follow-up rule. Read with
 * `attendance.register.read` or `school.profile.read`; changed only with `school.profile.update`.
 * The server validates the bounds (a 5–60 school-day window; a threshold of 1 up to the window).
 */
export function AttendanceFollowUpSettingCard({ canUpdate }: { canUpdate: boolean }) {
  const { school } = useAuth();
  const queryClient = useQueryClient();
  const id = useId();
  const setting = useSchoolData<{ data: Setting }>("/attendance/follow-up-setting");
  const [draft, setDraft] = useState<{ threshold: string; window: string } | null>(null);
  const save = useMutation({
    mutationFn: (body: { absentDaysThreshold: number; windowSchoolDays: number }) =>
      apiRequest<{ data: Setting }>(
        `/schools/${encodeURIComponent(school?.id ?? "")}/attendance/follow-up-setting`,
        { method: "PUT", body },
      ),
    onSuccess: () => {
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["school-data", school?.id] });
    },
  });

  const current = setting.data?.data;
  const values = draft ?? {
    threshold: String(current?.absentDaysThreshold ?? ""),
    window: String(current?.windowSchoolDays ?? ""),
  };

  return (
    <Card className="max-w-2xl shadow-none">
      <CardContent className="space-y-4 p-4 sm:p-6">
        <section aria-labelledby={`${id}-heading`} className="space-y-3">
          <h3 className="text-base font-semibold" id={`${id}-heading`}>
            Attendance follow-up
          </h3>
          <p className="text-sm text-muted-foreground">
            Students absent on at least this many of the school's most recent school days are listed
            for attendance follow-up. It is not a welfare or disciplinary finding.
          </p>
          {setting.isError ? (
            <RequestError error={setting.error} />
          ) : setting.isPending || !current ? (
            <p className="text-sm text-muted-foreground" role="status">
              Loading setting...
            </p>
          ) : (
            <>
              <p className="text-sm" data-testid="attendance-follow-up-current">
                Absent on at least {current.absentDaysThreshold} of the last{" "}
                {current.windowSchoolDays} school days
                {current.isDefault ? " (approved default)" : " (set by the school)"}.
              </p>
              {canUpdate ? (
                <form
                  className="space-y-3"
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    save.mutate({
                      absentDaysThreshold: Number(values.threshold),
                      windowSchoolDays: Number(values.window),
                    });
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-sm" htmlFor={`${id}-threshold`}>
                      <span className="block font-medium">Absent school days</span>
                      <input
                        className="h-9 w-full rounded-md border bg-background px-2"
                        id={`${id}-threshold`}
                        max={60}
                        min={1}
                        onChange={(event) => setDraft({ ...values, threshold: event.target.value })}
                        type="number"
                        value={values.threshold}
                      />
                    </label>
                    <label className="space-y-1 text-sm" htmlFor={`${id}-window`}>
                      <span className="block font-medium">Within the last school days</span>
                      <input
                        className="h-9 w-full rounded-md border bg-background px-2"
                        id={`${id}-window`}
                        max={60}
                        min={5}
                        onChange={(event) => setDraft({ ...values, window: event.target.value })}
                        type="number"
                        value={values.window}
                      />
                    </label>
                  </div>
                  {save.error && <RequestError error={save.error} />}
                  {save.isSuccess && !draft && (
                    <p className="text-sm text-green-700" role="status">
                      Attendance follow-up setting saved.
                    </p>
                  )}
                  <Button disabled={save.isPending || !draft} type="submit">
                    {save.isPending ? "Saving..." : "Save follow-up setting"}
                  </Button>
                </form>
              ) : (
                <p className="text-sm text-muted-foreground" role="status">
                  You have view-only access to this setting.
                </p>
              )}
            </>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
