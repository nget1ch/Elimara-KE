// apps/web/src/hooks/useAuth.tsx
import { createContext, useContext, type ReactNode } from "react";

/**
 * Minimal authentication hook used by the Library pages.
 * It provides a `permissions` array and an optional `user` object.
 * The real authentication implementation can replace this stub later.
 */
interface AuthContextProps {
  user?: { id: string; name: string };
  permissions: string[];
}

// Default empty context – components will receive no permissions by default.
const AuthContext = createContext<AuthContextProps>({ permissions: [] });

/** Provider that can be used in tests or storybook to supply custom permissions. */
export const AuthProvider = ({
  children,
  user,
  permissions = [],
}: {
  children: ReactNode;
  user?: { id: string; name: string };
  permissions?: string[];
}) => (
  <AuthContext.Provider value={{ user, permissions }}>
    {children}
  </AuthContext.Provider>
);

/** Hook used throughout the app to access authentication info. */
export const useAuth = () => useContext(AuthContext);
