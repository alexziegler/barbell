import { Install } from '../components/Install';
import { useLog } from '../components/WorkoutSync';
import { useEffect, useState } from 'react';
import { signOut } from '../lib/api';
import { supabase } from '../lib/supabaseClient';
import { recomputePRs } from '../lib/api';

export default function Settings() {
  const { count, online, refresh, syncing } = useLog();
  const [logoutError, setLogoutError] = useState(false);

  async function logout() {
    if (count && !confirm('Unsynced sets will remain on this device until you sign back in. Sign out?')) return;
    try {
      await signOut();
    } catch {
      setLogoutError(true);
    }
  }

  function RebuildPRs() {
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);
    const [err, setErr] = useState<string | null>(null);

    const run = async () => {
      setBusy(true); setMsg(null); setErr(null);
      try {
        await recomputePRs();
        setMsg('PRs recomputed from your existing sets.');
      } catch (e: any) {
        setErr(e.message ?? 'Failed to recompute PRs');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="form-grid">
        <p className="text-muted">
          Recalculate personal records from your saved sets.
        </p>
        {msg && <div className="text-success">{msg}</div>}
        {err && <div className="text-danger">{err}</div>}
        <div className="form-actions">
          <button className="primary" onClick={run} disabled={busy}>
            {busy ? 'Rebuilding…' : 'Rebuild PRs'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container settings-page">
      <h1>Settings</h1>
      <section>
        <h2 className="section-label">Workout Sync</h2>
        <div className="input-group">
          <div className="input-row"><span>Pending changes</span><span className="unit">{count}</span></div>
          <button className="sync-button" onClick={refresh} disabled={!online || syncing}>{syncing ? 'Syncing…' : 'Sync Now'}</button>
        </div>
      </section>
      {!online && <p>Reconnect to change your password or rebuild records.</p>}
      {online && <>
        <div className="card form-grid">
          <h3 className="mt-0">Password</h3>
          <PasswordChanger />
        </div>
        <div className="card form-grid">
          <h3 className="mt-0">Personal Records</h3>
          <RebuildPRs />
        </div>
      </>}
      <Install />
      <div className="card">
        {logoutError && <p role="alert">Could not sign out. Reconnect and try again.</p>}
        <button className="ghost" onClick={logout}>Sign out</button>
      </div>
    </div>
  );
}

function PasswordChanger() {
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  // fetch current user email (purely informational)
  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      setEmail(data.user?.email ?? null);
    });
    return () => { mounted = false; };
  }, []);

  const onSave = async () => {
    setErr(null);
    setMsg(null);
    if (!pw1 || pw1.length < 8) {
      setErr('Use at least 8 characters.');
      return;
    }
    if (pw1 !== pw2) {
      setErr('Passwords do not match.');
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: pw1 });
    setSaving(false);
    if (error) {
      setErr(error.message);
    } else {
      setMsg('Password updated.');
      setPw1('');
      setPw2('');
    }
  };

  return (
    <div className="form-grid">
      {email && <div className="text-muted text-small">Signed in as <strong>{email}</strong></div>}
      <div className="form-field">
        <label htmlFor="new-password">New password</label>
        <input id="new-password"
          type="password"
          value={pw1}
          onChange={(e) => setPw1(e.target.value)}
          placeholder="••••••••"
          autoComplete="new-password"
        />
      </div>
      <div className="form-field">
        <label htmlFor="confirm-password">Confirm password</label>
        <input id="confirm-password"
          type="password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          placeholder="••••••••"
          autoComplete="new-password"
        />
      </div>
      {err && <div className="text-danger">{err}</div>}
      {msg && <div className="text-success">{msg}</div>}
      <div className="form-actions">
        <button className="primary" onClick={onSave} disabled={saving}>Save password</button>
      </div>
    </div>
  );
}
