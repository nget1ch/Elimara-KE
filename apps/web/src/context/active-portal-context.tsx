import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/app/auth-provider";
import {
  type PortalId,
  normalizePortalId,
  PORTAL_ROUTES,
  PORTAL_METADATA,
} from "@/lib/portal-ids";

export const ACTIVE_PORTAL_STORAGE_KEY = "elimara_active_portal";
export const ACTIVE_PORTAL_USER_KEY = "elimara_active_portal_user";
export const ACTIVE_PORTAL_SCHOOL_KEY = "elimara_active_portal_school";

export interface ActivePortalContextValue {
  activePortalId: PortalId | null;
  setActivePortalId: (portalId: PortalId | string | null) => void;
  clearActivePortal: () => void;
  activePortalRoute: string | null;
  activePortalLabel: string | null;
}

const ActivePortalContext = createContext<ActivePortalContextValue | null>(null);

function readValidStoredPortal(currentUserId?: string, currentSchoolId?: string): PortalId | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY);
    if (!raw) return null;

    const normalized = normalizePortalId(raw);
    if (!normalized) {
      clearPortalStorage();
      return null;
    }

    const storedUser = sessionStorage.getItem(ACTIVE_PORTAL_USER_KEY);
    if (storedUser && currentUserId && storedUser !== currentUserId) {
      clearPortalStorage();
      return null;
    }

    const storedSchool = sessionStorage.getItem(ACTIVE_PORTAL_SCHOOL_KEY);
    if (storedSchool && currentSchoolId && storedSchool !== currentSchoolId) {
      clearPortalStorage();
      return null;
    }

    return normalized;
  } catch {
    return null;
  }
}

function clearPortalStorage() {
  try {
    sessionStorage.removeItem(ACTIVE_PORTAL_STORAGE_KEY);
    sessionStorage.removeItem(ACTIVE_PORTAL_USER_KEY);
    sessionStorage.removeItem(ACTIVE_PORTAL_SCHOOL_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function writePortalStorage(portalId: PortalId, userId?: string, schoolId?: string) {
  try {
    sessionStorage.setItem(ACTIVE_PORTAL_STORAGE_KEY, portalId);
    if (userId) {
      sessionStorage.setItem(ACTIVE_PORTAL_USER_KEY, userId);
    } else {
      sessionStorage.removeItem(ACTIVE_PORTAL_USER_KEY);
    }
    if (schoolId) {
      sessionStorage.setItem(ACTIVE_PORTAL_SCHOOL_KEY, schoolId);
    } else {
      sessionStorage.removeItem(ACTIVE_PORTAL_SCHOOL_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function ActivePortalProvider({ children }: { children: ReactNode }) {
  const { user, school, loading } = useAuth();
  const userId = user?.id;
  const schoolId = school?.id;

  const [activePortalId, setActivePortalIdState] = useState<PortalId | null>(() =>
    readValidStoredPortal(userId, schoolId),
  );

  const prevUserIdRef = useRef<string | undefined>(userId);
  const prevSchoolIdRef = useRef<string | undefined>(schoolId);

  // Restore or clear when auth finishes loading, user logs out, or user changes
  useEffect(() => {
    if (loading) return;

    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = userId;

    if (!userId) {
      setActivePortalIdState(null);
      clearPortalStorage();
      return;
    }

    if (prevUserId && prevUserId !== userId) {
      // User changed to a different authenticated user! Prevent inheriting prior selection
      setActivePortalIdState(null);
      clearPortalStorage();
      return;
    }

    // Auth finished loading with a valid user: restore stored portal if valid for user & school
    const restored = readValidStoredPortal(userId, schoolId);
    if (restored) {
      setActivePortalIdState(restored);
    }
  }, [loading, userId, schoolId]);

  // Reset or revalidate when school context changes
  useEffect(() => {
    const prevSchoolId = prevSchoolIdRef.current;
    prevSchoolIdRef.current = schoolId;

    if (prevSchoolId !== undefined && prevSchoolId !== schoolId) {
      // School changed: reset active portal so new school context is evaluated afresh
      setActivePortalIdState(null);
      clearPortalStorage();
    }
  }, [schoolId]);

  const setActivePortalId = useCallback(
    (target: PortalId | string | null) => {
      if (!target) {
        setActivePortalIdState(null);
        clearPortalStorage();
        return;
      }
      const normalized = normalizePortalId(target);
      if (!normalized) {
        setActivePortalIdState(null);
        clearPortalStorage();
        return;
      }
      setActivePortalIdState(normalized);
      writePortalStorage(normalized, userId, schoolId);
    },
    [userId, schoolId],
  );

  const clearActivePortal = useCallback(() => {
    setActivePortalIdState(null);
    clearPortalStorage();
  }, []);

  const activePortalRoute = activePortalId ? PORTAL_ROUTES[activePortalId] : null;
  const activePortalLabel = activePortalId ? PORTAL_METADATA[activePortalId]?.label ?? null : null;

  const value = useMemo<ActivePortalContextValue>(
    () => ({
      activePortalId,
      setActivePortalId,
      clearActivePortal,
      activePortalRoute,
      activePortalLabel,
    }),
    [activePortalId, setActivePortalId, clearActivePortal, activePortalRoute, activePortalLabel],
  );

  return <ActivePortalContext.Provider value={value}>{children}</ActivePortalContext.Provider>;
}

export function useActivePortal(): ActivePortalContextValue {
  const context = useContext(ActivePortalContext);
  if (!context) {
    // Fail closed with a default fallback rather than throwing if rendered outside provider
    return {
      activePortalId: null,
      setActivePortalId: () => {},
      clearActivePortal: () => {},
      activePortalRoute: null,
      activePortalLabel: null,
    };
  }
  return context;
}
