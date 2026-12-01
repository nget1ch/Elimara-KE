import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";

import { useAuth } from "@/app/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiClientError } from "@/lib/api/client";

export function LoginPage() {
  const { login, error: sessionError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (loginError) {
      setError(loginErrorMessage(loginError));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in to Elimara</CardTitle>
          <p className="text-sm text-muted-foreground">
            Use your school account to open your authorized workspace.
          </p>
        </CardHeader>
        <CardContent>
          <form aria-busy={submitting} className="space-y-4" onSubmit={submit}>
            {(error || sessionError) && (
              <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {error ?? sessionError}
              </p>
            )}
            <label className="block space-y-1.5 text-sm">
              <span>Email</span>
              <input
                autoComplete="email"
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                disabled={submitting}
                maxLength={320}
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <div className="space-y-1.5 text-sm">
              <label htmlFor="password" className="block">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  autoComplete="current-password"
                  className="h-10 w-full rounded-md border border-input bg-background pl-3 pr-10"
                  disabled={submitting}
                  maxLength={1024}
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "View password"}
                  title={showPassword ? "Hide password" : "View password"}
                  disabled={submitting}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-r-md disabled:pointer-events-none disabled:opacity-50"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <Button className="w-full" disabled={submitting} type="submit">
              {submitting ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

function loginErrorMessage(error: unknown) {
  if (error instanceof ApiClientError) {
    if (error.status === 401 || error.code === "INVALID_CREDENTIALS") {
      return "Email or password is incorrect.";
    }
    if (error.status === 429) {
      return "Too many sign-in attempts. Wait a while before trying again.";
    }
    if (error.status === 403) {
      return "Sign-in was blocked by a security policy. Contact your administrator.";
    }
    if (error.code === "NETWORK_ERROR") {
      return "The service could not be reached. Check your connection and try again.";
    }
    if (error.status >= 500) {
      return "The sign-in service is temporarily unavailable. Try again later.";
    }
  }

  return "We couldn't sign you in. Check your details and try again.";
}
