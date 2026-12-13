import { WorkoutSync, useLog } from './components/WorkoutSync';
import { RestProvider } from './components/RestTimer';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { Dumbbell, Clock, LineChart, Settings } from 'lucide-react';

const tabs = [
  { to: '/', label: 'Log', icon: Dumbbell },
  { to: '/history', label: 'History', icon: Clock },
  { to: '/charts', label: 'Charts', icon: LineChart },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const { pathname } = useLocation();
  const current = tabs.find(tab => tab.to === pathname) ?? tabs[0];
  return (
    <div className="container app-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="app-header">
        <Link className="brand" to="/"><Dumbbell size={27} strokeWidth={2.8} />Barbell</Link>
        <nav className="app-nav" aria-label="Main">
          {tabs.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} aria-current={current.to === to ? 'page' : undefined}>
              <Icon size={20} aria-hidden />{label}
            </Link>
          ))}
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <WorkoutSync><RestProvider><Page /></RestProvider></WorkoutSync>
      </main>
    </div>
  );
}

function Page() {
  const { pathname } = useLocation();
  const { online, count, refresh } = useLog();
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current !== pathname) {
      previous.current = pathname;
      document.getElementById('main')?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      if (pathname === '/') void refresh();
    }
  }, [pathname, refresh]);
  if ((pathname === '/history' || pathname === '/charts') && (!online || count)) {
    return <section className="card"><p>History and charts are available once your workouts sync.</p>
      <Link to="/">Return to Log</Link></section>;
  }
  return <Outlet />;
}
