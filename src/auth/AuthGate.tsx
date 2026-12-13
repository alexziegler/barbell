// src/auth/AuthGate.tsx
import { createContext, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';

export const Account = createContext('');

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState('');
  const navigate = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    let mounted = true;

    // initial check
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const hasSession = !!data.session;
      setUserId(data.session?.user.id ?? '');
      setReady(true);

      if (!hasSession && loc.pathname !== '/login') navigate('/login');
      if (hasSession && loc.pathname === '/login') navigate('/');
    });

    // react to changes (password login, magic link, sign out)
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      const hasSession = !!session;
      setUserId(session?.user.id ?? '');
      if (!hasSession && loc.pathname !== '/login') navigate('/login');
      if (hasSession && loc.pathname === '/login') navigate('/');
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [navigate, loc.pathname]);

  if (!ready) return <div className="container">Loading…</div>;
  // While unauthenticated and redirecting to /login, render nothing to avoid flashes
  if (!userId) return null;

  return <Account.Provider key={userId} value={userId}>{children}</Account.Provider>;
}