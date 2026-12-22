import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

interface AuthContextType {
  session: Session | null;
  user: User | null;
  isAdmin: boolean;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  isAdmin: false,
  loading: true,
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const roleRequestId = useRef(0);

  useEffect(() => {
    let authEventVersion = 0;

    const updateAdminRole = (userId: string | null) => {
      const requestId = ++roleRequestId.current;
      setIsAdmin(false);

      if (!userId) return;

      // Defer Supabase calls until the auth callback releases the client lock.
      window.setTimeout(() => {
        void supabase.rpc("has_role", {
          _user_id: userId,
          _role: "admin",
        }).then(({ data, error }) => {
          if (requestId === roleRequestId.current) {
            setIsAdmin(!error && Boolean(data));
          }
        }).catch(() => {
          if (requestId === roleRequestId.current) setIsAdmin(false);
        });
      }, 0);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventVersion += 1;
      setSession(session);
      updateAdminRole(session?.user.id ?? null);
      setLoading(false);
    });

    const initialAuthEventVersion = authEventVersion;
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (authEventVersion !== initialAuthEventVersion) return;

      setSession(session);
      updateAdminRole(session?.user.id ?? null);
      setLoading(false);
    }).catch(() => {
      if (authEventVersion !== initialAuthEventVersion) return;

      setSession(null);
      updateAdminRole(null);
      setLoading(false);
    });

    return () => {
      roleRequestId.current += 1;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setIsAdmin(false);
  };

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, isAdmin, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
