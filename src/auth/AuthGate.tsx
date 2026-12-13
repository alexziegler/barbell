import { createContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';

export const Account = createContext('');
const lastAccount = 'barbell:offline-account';

// This marker identifies the local cache only. Sync still checks the current
// Supabase session for every write, including after reconnecting.
function offlineAccount() {
  try { return !navigator.onLine ? localStorage.getItem(lastAccount) ?? '' : ''; }
  catch { return ''; }
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    function select(id: string) {
      if (!active) return;
      try {
        if (id) localStorage.setItem(lastAccount, id);
        else localStorage.removeItem(lastAccount);
      } catch { /* A live session still works without the offline marker. */ }
      setUserId(id);
      if (!id) navigate('/login', { replace: true });
    }
    const check = async () => {
      const { data, error } = await supabase.auth.getSession();
      // Supabase may need the network to renew an expired session. Only
      // use the cached account for that transient failure, never on sign-out.
      if (error?.name === 'AuthRetryableFetchError' && offlineAccount()) {
        if (active) setUserId(offlineAccount());
        return;
      }
      select(data.session?.user.id ?? '');
    };
    void check();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) select(session.user.id);
      else if (event === 'SIGNED_OUT') select('');
    });
    window.addEventListener('online', check);
    return () => {
      active = false;
      window.removeEventListener('online', check);
      sub.subscription.unsubscribe();
    };
  }, [navigate]);

  if (!userId) return <div className="container" role="status">Loading…</div>;
  return <Account.Provider key={userId} value={userId}>{children}</Account.Provider>;
}
