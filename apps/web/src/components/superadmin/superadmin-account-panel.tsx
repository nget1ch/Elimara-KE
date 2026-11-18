import { useQuery } from "@tanstack/react-query";
import {
  ChevronsUpDown,
  LifeBuoy,
  LogOut,
  Mail,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { usePlatformAccess } from "@/components/superadmin/superadmin-access-gate";
import {
  AccountPhoneField,
  SupportContactsEditor,
  useAccountTheme,
} from "@/components/superadmin/superadmin-account-settings";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { hasPlatformCapability } from "@/config/platform-capabilities";
import { platformRoleLabels } from "@/config/platform-roles";
import { apiRequest } from "@/lib/api/client";
import type { PlatformMfaStatus } from "@/lib/api/platform-types";
import type { ThemePreference } from "@/lib/platform-theme";

const themeOptions: readonly { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3 border-t pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function ReadOnlyField({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="break-words text-sm font-medium text-foreground">{value}</p>
      </div>
    </div>
  );
}

/**
 * The platform account button and its panel. Only settings with a supported API or a local-only
 * preference are offered; everything else says plainly that it is unavailable.
 */
export function SuperadminAccountPanel({
  theme,
  onNavigate,
}: {
  theme: {
    preference: ThemePreference;
    setPreference(value: ThemePreference): void;
    saved: boolean;
  };
  onNavigate?: () => void;
}) {
  const { user, logout } = useAuth();
  const { role } = usePlatformAccess();
  const [open, setOpen] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [logoutPending, setLogoutPending] = useState(false);
  const logoutPendingRef = useRef(false);
  const mfa = useQuery({
    queryKey: ["platform-mfa-status"],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformMfaStatus }>("/platform/mfa/status", { signal }),
    retry: false,
  });
  const canOpenSecurity = hasPlatformCapability(role, "viewSecurityStatus");
  const hasAccountSettings = hasPlatformCapability(role, "useAccountSettings");
  const accountTheme = useAccountTheme(hasAccountSettings, theme);
  const email = user?.email || "Signed-in user";

  async function handleLogout() {
    if (logoutPendingRef.current) return;
    logoutPendingRef.current = true;
    setLogoutPending(true);
    setLogoutError(null);
    try {
      await logout();
    } catch {
      setLogoutError("Sign out could not be confirmed. Please try again.");
    } finally {
      logoutPendingRef.current = false;
      setLogoutPending(false);
    }
  }

  const mfaLabel = mfa.isPending
    ? "Checking..."
    : mfa.isError
      ? "Status unavailable"
      : mfa.data.data.sessionVerified
        ? "Verified for this session"
        : mfa.data.data.enrolled
          ? "Verification required"
          : "Not enrolled";
  // Only the server's status decides this; an unknown status offers no shortcut.
  const mfaAction =
    mfa.isSuccess && !mfa.data.data.sessionVerified
      ? mfa.data.data.enrolled
        ? { label: "Verify MFA now", href: "/superadmin/security?verify=1" }
        : { label: "Set up MFA", href: "/superadmin/security" }
      : null;

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger asChild>
        <button
          aria-label={`Account and preferences for ${email}`}
          className="flex w-full min-w-0 items-center gap-2.5 rounded-xl border bg-card p-3 text-left shadow-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          type="button"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <User aria-hidden="true" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-foreground">{email}</span>
            <span className="block truncate text-[10px] text-muted-foreground">
              <span className="sr-only">Signed in as </span>
              {platformRoleLabels[role]}
            </span>
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </SheetTrigger>
      <SheetContent
        className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md"
        side="right"
      >
        <SheetHeader className="border-b px-6 py-5 text-left">
          <SheetTitle>Account and preferences</SheetTitle>
          <SheetDescription>Your platform console account and appearance.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-5 px-6 py-5">
          <Section
            description="Your personal platform account. Changing your sign-in email is not available yet; your phone number can be updated here."
            title="Account profile"
          >
            <div className="grid gap-2">
              <ReadOnlyField icon={Mail} label="Sign-in email" value={email} />
              <AccountPhoneField enabled={hasAccountSettings} />
              <ReadOnlyField icon={User} label="Platform role" value={platformRoleLabels[role]} />
            </div>
          </Section>

          <Section
            description="Platform-wide contacts that schools use to reach Elimara support. These are not your personal contact details."
            title="Customer support contacts"
          >
            <SupportContactsEditor
              canEdit={hasPlatformCapability(role, "editSupportContacts")}
              canRead={hasAccountSettings}
            />
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <LifeBuoy aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              Shared across the platform. Only Platform Administrators can change them.
            </p>
          </Section>

          <Section
            description="A personal preference for your account. System follows your device setting."
            title="Appearance"
          >
            <fieldset>
              <legend className="sr-only">Theme</legend>
              <div className="grid grid-cols-3 gap-2">
                {themeOptions.map((option) => {
                  const Icon = option.icon;
                  const checked = theme.preference === option.value;
                  return (
                    <label
                      className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-xs font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                        checked ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent"
                      }`}
                      key={option.value}
                    >
                      <input
                        checked={checked}
                        className="sr-only"
                        name="platform-theme"
                        onChange={() => accountTheme.choose(option.value)}
                        type="radio"
                        value={option.value}
                      />
                      <Icon aria-hidden="true" className="size-4" />
                      {option.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <p
              className={`text-xs ${accountTheme.failed ? "text-destructive" : "text-muted-foreground"}`}
              role="status"
            >
              {accountTheme.status}
            </p>
            {!theme.saved ? (
              <p className="text-xs text-destructive" role="alert">
                This browser did not allow the preference to be saved. It applies until you close
                the console.
              </p>
            ) : null}
          </Section>

          <Section title="Security">
            <ReadOnlyField
              icon={ShieldCheck}
              label="Multi-factor authentication"
              value={mfaLabel}
            />
            {canOpenSecurity && mfaAction ? (
              <Button asChild className="w-full justify-start">
                <Link
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                  }}
                  to={mfaAction.href}
                >
                  <ShieldCheck aria-hidden="true" className="mr-2 size-4" />
                  {mfaAction.label}
                </Link>
              </Button>
            ) : null}
            {canOpenSecurity ? (
              <Button asChild className="w-full justify-start" variant="outline">
                <Link
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                  }}
                  to="/superadmin/security"
                >
                  <ShieldCheck aria-hidden="true" className="mr-2 size-4" />
                  Security and MFA
                </Link>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Your role cannot open the Security area.
              </p>
            )}
          </Section>
        </div>
        <div className="space-y-2 border-t px-6 py-4">
          <Button
            className="w-full hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
            disabled={logoutPending}
            onClick={() => void handleLogout()}
            variant="outline"
          >
            <LogOut aria-hidden="true" className="mr-2 size-4" />
            {logoutPending ? "Signing out..." : "Sign out"}
          </Button>
          {logoutError ? (
            <p className="text-xs text-destructive" role="alert">
              {logoutError}
            </p>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
