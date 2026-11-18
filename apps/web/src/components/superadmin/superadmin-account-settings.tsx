import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
  PlatformMutationError,
  PlatformQueryError,
} from "@/components/superadmin/platform-query-error";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import type {
  PlatformAccountProfile,
  PlatformSupportContacts,
  PlatformThemePreference,
} from "@/lib/api/platform-types";
import type { ThemePreference } from "@/lib/platform-theme";

const phonePattern = /^\+?[0-9 ()-]{7,40}$/;
const inputClassName =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const profileKey = ["platform-account-profile"] as const;

const toServerTheme: Record<ThemePreference, PlatformThemePreference> = {
  light: "LIGHT",
  dark: "DARK",
  system: "SYSTEM",
};
const fromServerTheme: Record<PlatformThemePreference, ThemePreference> = {
  LIGHT: "light",
  DARK: "dark",
  SYSTEM: "system",
};

export function useAccountProfile(enabled: boolean) {
  return useQuery({
    queryKey: profileKey,
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformAccountProfile }>("/platform/me/profile", { signal }),
    enabled,
    retry: false,
  });
}

/**
 * Keeps the theme in step with the account (TD-5). The saved account preference is applied once
 * when it loads; each change is saved to the account, and the browser copy remains a fallback.
 */
export function useAccountTheme(
  enabled: boolean,
  theme: { preference: ThemePreference; setPreference(value: ThemePreference): void },
) {
  const queryClient = useQueryClient();
  const profile = useAccountProfile(enabled);
  const applied = useRef(false);
  const serverTheme = profile.data?.data.themePreference;
  const { setPreference } = theme;

  useEffect(() => {
    if (applied.current || !serverTheme || !(serverTheme in fromServerTheme)) return;
    applied.current = true;
    setPreference(fromServerTheme[serverTheme]);
  }, [serverTheme, setPreference]);

  const save = useMutation({
    mutationFn: (value: ThemePreference) =>
      apiRequest<{ data: PlatformAccountProfile }>("/platform/me/profile", {
        method: "PATCH",
        body: { themePreference: toServerTheme[value] },
      }),
    onSuccess: (response) => queryClient.setQueryData(profileKey, response),
  });

  return {
    choose(value: ThemePreference) {
      applied.current = true;
      setPreference(value);
      if (enabled) save.mutate(value);
    },
    status: !enabled
      ? "Saved in this browser only: your role has no account settings."
      : save.isPending
        ? "Saving to your account..."
        : save.isError
          ? "Not saved to your account; it applies in this browser only."
          : save.isSuccess
            ? "Saved to your account."
            : "Saved to your account and applied across the platform console.",
    failed: save.isError,
  };
}

/** The signed-in user's own phone number. Email changes are not available. */
export function AccountPhoneField({ enabled }: { enabled: boolean }) {
  const queryClient = useQueryClient();
  const id = useId();
  const profile = useAccountProfile(enabled);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [validation, setValidation] = useState("");
  const [notice, setNotice] = useState("");
  const save = useMutation({
    mutationFn: (contactPhone: string | null) =>
      apiRequest<{ data: PlatformAccountProfile }>("/platform/me/profile", {
        method: "PATCH",
        body: { contactPhone },
      }),
    onSuccess: (response) => {
      queryClient.setQueryData(profileKey, response);
      setEditing(false);
      setNotice(response.data.contactPhone ? "Phone number saved." : "Phone number removed.");
    },
  });

  if (!enabled) {
    return <p className="text-sm text-muted-foreground">Your role has no account settings.</p>;
  }
  if (profile.isPending) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (profile.isError) {
    return (
      <PlatformQueryError
        error={profile.error}
        onRetry={() => void profile.refetch()}
        resource="your account settings"
      />
    );
  }
  const current = profile.data.data.contactPhone;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed && !phonePattern.test(trimmed)) {
      setValidation("Use 7 to 40 digits, spaces, brackets or hyphens, with an optional leading +.");
      return;
    }
    setValidation("");
    save.mutate(trimmed || null);
  }

  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 px-3 py-2.5">
      <p className="text-xs font-medium text-muted-foreground">Phone number</p>
      {editing ? (
        <form className="space-y-2" noValidate onSubmit={submit}>
          <label className="sr-only" htmlFor={`${id}-phone`}>
            Your phone number
          </label>
          <input
            autoComplete="tel"
            className={inputClassName}
            disabled={save.isPending}
            id={`${id}-phone`}
            onChange={(event) => setValue(event.target.value)}
            value={value}
          />
          {validation && (
            <p className="text-xs text-destructive" role="alert">
              {validation}
            </p>
          )}
          <PlatformMutationError error={save.error} />
          <div className="flex gap-2">
            <Button disabled={save.isPending} size="sm" type="submit">
              {save.isPending ? "Saving..." : "Save phone"}
            </Button>
            <Button
              disabled={save.isPending}
              onClick={() => setEditing(false)}
              size="sm"
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">{current ?? "Not recorded"}</p>
          <Button
            onClick={() => {
              save.reset();
              setNotice("");
              setValue(current ?? "");
              setEditing(true);
            }}
            size="sm"
            variant="outline"
          >
            {current ? "Change" : "Add"}
          </Button>
        </div>
      )}
      {notice && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}

const supportFields = [
  { key: "supportEmail", label: "Support email", type: "email" },
  { key: "supportPhone", label: "Support phone", type: "tel" },
  { key: "supportUrl", label: "Support website", type: "url" },
  { key: "supportHours", label: "Support hours", type: "text" },
] as const;

type SupportKey = (typeof supportFields)[number]["key"];

/** Platform-wide support contacts shown to schools. Administrators may change them. */
export function SupportContactsEditor({
  canRead,
  canEdit,
}: {
  canRead: boolean;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const id = useId();
  const contacts = useQuery({
    queryKey: ["platform-support-contacts"],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformSupportContacts }>("/platform/support-contacts", { signal }),
    enabled: canRead,
    retry: false,
  });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<SupportKey, string>>({
    supportEmail: "",
    supportPhone: "",
    supportUrl: "",
    supportHours: "",
  });
  const [validation, setValidation] = useState("");
  const [notice, setNotice] = useState("");
  const save = useMutation({
    mutationFn: (body: Record<SupportKey, string | null>) =>
      apiRequest<{ data: PlatformSupportContacts }>("/platform/support-contacts", {
        method: "PUT",
        body,
      }),
    onSuccess: (response) => {
      queryClient.setQueryData(["platform-support-contacts"], response);
      setEditing(false);
      setNotice("Support contacts saved.");
    },
  });

  if (!canRead) {
    return <p className="text-sm text-muted-foreground">Your role cannot view support contacts.</p>;
  }
  if (contacts.isPending) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (contacts.isError) {
    return (
      <PlatformQueryError
        error={contacts.error}
        onRetry={() => void contacts.refetch()}
        resource="support contacts"
      />
    );
  }
  const saved = contacts.data.data;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(
      supportFields.map(({ key }) => [key, form[key].trim() || null]),
    ) as Record<SupportKey, string | null>;
    if (body.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.supportEmail)) {
      return setValidation("Enter a valid support email address.");
    }
    if (body.supportPhone && !phonePattern.test(body.supportPhone)) {
      return setValidation("Enter a valid support phone number.");
    }
    if (body.supportUrl && !/^https:\/\/\S+$/.test(body.supportUrl)) {
      return setValidation("The support website must start with https://.");
    }
    setValidation("");
    save.mutate(body);
  }

  return (
    <div className="space-y-2">
      {editing ? (
        <form className="space-y-2" noValidate onSubmit={submit}>
          {supportFields.map((field) => (
            <label className="block space-y-1" htmlFor={`${id}-${field.key}`} key={field.key}>
              <span className="text-xs font-medium">{field.label}</span>
              <input
                className={inputClassName}
                disabled={save.isPending}
                id={`${id}-${field.key}`}
                onChange={(event) => setForm({ ...form, [field.key]: event.target.value })}
                type={field.type}
                value={form[field.key]}
              />
            </label>
          ))}
          {validation && (
            <p className="text-xs text-destructive" role="alert">
              {validation}
            </p>
          )}
          <PlatformMutationError error={save.error} />
          <div className="flex gap-2">
            <Button disabled={save.isPending} size="sm" type="submit">
              {save.isPending ? "Saving..." : "Save support contacts"}
            </Button>
            <Button
              disabled={save.isPending}
              onClick={() => setEditing(false)}
              size="sm"
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <dl className="grid gap-2">
            {supportFields.map((field) => (
              <div className="rounded-lg border bg-muted/30 px-3 py-2" key={field.key}>
                <dt className="text-xs font-medium text-muted-foreground">{field.label}</dt>
                <dd className="break-words text-sm font-medium">
                  {saved[field.key] ?? "Not configured"}
                </dd>
              </div>
            ))}
          </dl>
          {canEdit && (
            <Button
              onClick={() => {
                save.reset();
                setNotice("");
                setForm({
                  supportEmail: saved.supportEmail ?? "",
                  supportPhone: saved.supportPhone ?? "",
                  supportUrl: saved.supportUrl ?? "",
                  supportHours: saved.supportHours ?? "",
                });
                setEditing(true);
              }}
              size="sm"
              variant="outline"
            >
              Edit support contacts
            </Button>
          )}
        </>
      )}
      {notice && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
