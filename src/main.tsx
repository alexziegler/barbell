import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './styles/main.css';
import App from './App';
import Login from './auth/Login';
import Log from './routes/Log';
import History from './routes/History';

import Settings from './routes/Settings';
import AuthGate from './auth/AuthGate';

const Charts = React.lazy(() => import('./routes/Charts'));

const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <AuthGate>
        <App />
      </AuthGate>
    ),
    children: [
      { path: '/', element: <Log /> },
      { path: '/history', element: <History /> },
      { path: '/charts', element: <React.Suspense fallback={<p role="status">Loading charts…</p>}><Charts /></React.Suspense> },
      { path: '/settings', element: <Settings /> },
    ],
  },
  { path: '/login', element: <Login /> },
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    window.dispatchEvent(new Event('barbell-offline-unavailable'));
  });
}
