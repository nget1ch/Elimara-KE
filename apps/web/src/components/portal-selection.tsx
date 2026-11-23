import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { type AuthorizedPortal } from "@/lib/portal-utils";
import { useActivePortal } from "@/context/active-portal-context";

/**
 * Portal selector UI shown when a user has multiple authorized portals.
 * Normalizes selection into canonical active-portal state and navigates
 * to the portal's verified destination route.
 */
export function PortalSelection({ portals }: { portals: AuthorizedPortal[] }) {
  const navigate = useNavigate();
  const { setActivePortalId } = useActivePortal();

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Select a portal</h1>
      <p className="text-sm text-muted-foreground">
        Choose a workspace portal to open. You can switch portals at any time.
      </p>
      <div className="flex w-full flex-col gap-3">
        {portals.map((portal) => (
          <Button
            key={portal.id}
            className="h-auto w-full justify-start py-3.5 px-4 text-left"
            variant="outline"
            onClick={() => {
              setActivePortalId(portal.id);
              if (portal.href) {
                void navigate(portal.href);
              } else {
                void navigate("/dashboard");
              }
            }}
          >
            <div className="flex flex-col items-start gap-1">
              <span className="font-semibold text-foreground">{portal.label}</span>
              <span className="text-xs text-muted-foreground">{portal.description}</span>
            </div>
          </Button>
        ))}
      </div>
    </main>
  );
}
