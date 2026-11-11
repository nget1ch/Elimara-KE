import { createContext, useContext } from "react";
import type { SchoolLeadershipRoleKey } from "@/lib/auth/school-role-context";

export const schoolLeadershipRoleLabels: Record<SchoolLeadershipRoleKey, string> = {
  school_owner_director: "School Owner / Director",
  principal_headteacher: "Principal / Headteacher",
  deputy_headteacher: "Deputy Headteacher",
};

/**
 * The leadership role verified by `SchoolLeadershipRoute` for the dashboard rendered inside it.
 * Null everywhere else. Presentation only: it changes wording, never access.
 */
export const VerifiedLeadershipRoleContext = createContext<SchoolLeadershipRoleKey | null>(null);

export function useVerifiedLeadershipRole(): SchoolLeadershipRoleKey | null {
  return useContext(VerifiedLeadershipRoleContext);
}
