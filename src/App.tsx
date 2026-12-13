import { WorkoutSync, useLog } from './components/WorkoutSync';
import { RestProvider } from './components/RestTimer';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import { NotebookPen, History, LineChart, Settings as SettingsIcon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export default function App() {
  const { pathname } = useLocation();
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  return (
    <div className="container">
      <a href="#main" className="skip-link">Skip to content</a>
      {!isMobile && (
        <nav className="app-nav">
          <Tab to="/" label="Log" icon={NotebookPen} active={pathname === '/'} />
          <Tab to="/history" label="History" icon={History} active={pathname.startsWith('/history')} />
          <Tab to="/charts" label="Charts" icon={LineChart} active={pathname.startsWith('/charts')} />
          <Tab to="/settings" label="Settings" icon={SettingsIcon} active={pathname.startsWith('/settings')} />
        </nav>
      )}

      <main id="main" tabIndex={-1} className={`app-main ${isMobile ? 'app-main-mobile' : ''}`}>
        <WorkoutSync><RestProvider><Page /></RestProvider></WorkoutSync>
      </main>
      
      {isMobile && (
        <BottomTabBar currentPath={pathname} />
      )}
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
      document.getElementById('main')?.focus();
      if (pathname === '/') void refresh();
    }
  }, [pathname, refresh]);
  if ((pathname === '/history' || pathname === '/charts') && (!online || count)) {
    return <section className="card"><p>History and charts are available once your workouts sync.</p>
      <Link to="/">Return to Log</Link></section>;
  }
  return <Outlet />;
}

function Tab({ to, label, active, icon: Icon }: { to: string; label: string; active: boolean; icon?: LucideIcon; }) {
  return (
    <Link to={to} aria-current={active ? "page" : undefined} className={`tab-link tab-button ${active ? 'primary' : 'ghost'}`}>
        {Icon && <Icon size={16} className="mr-sm" />}
        {label}
    </Link>
  );
}

function BottomTabBar({ currentPath }: { currentPath: string }) {
  const tabs = [
    { to: '/', label: 'Log', icon: NotebookPen, active: currentPath === '/' },
    { to: '/history', label: 'History', icon: History, active: currentPath.startsWith('/history') },
    { to: '/charts', label: 'Charts', icon: LineChart, active: currentPath.startsWith('/charts') },
    { to: '/settings', label: 'Settings', icon: SettingsIcon, active: currentPath.startsWith('/settings') }
  ];

  return (
    <nav className="bottom-tab-bar">
      {tabs.map((tab) => (
        <Link aria-current={tab.active ? "page" : undefined} key={tab.to} to={tab.to} className="bottom-tab-link">
          <div className={`bottom-tab ${tab.active ? 'active' : ''}`}>
            <span className="bottom-tab-icon">
              {tab.icon && <tab.icon size={20} />}
            </span>
            <span className="bottom-tab-label">{tab.label}</span>
          </div>
        </Link>
      ))}
    </nav>
  );
}