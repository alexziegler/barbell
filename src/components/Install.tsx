import { useEffect, useState } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}
let promptEvent: InstallPrompt | undefined;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event as InstallPrompt;
  window.dispatchEvent(new Event('barbell-install'));
});

export function Install() {
  const [available, setAvailable] = useState(!!promptEvent);
  const [installed, setInstalled] = useState(window.matchMedia('(display-mode: standalone)').matches);
  useEffect(() => {
    const ready = () => setAvailable(true);
    const done = () => setInstalled(true);
    window.addEventListener('barbell-install', ready);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('barbell-install', ready);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  return <section className="card">
    <h3 className="mt-0">{installed ? 'Barbell installed' : 'Install Barbell'}</h3>
    {!installed && (available
      ? <button className="primary" onClick={async () => {
          const prompt = promptEvent;
          promptEvent = undefined;
          setAvailable(false);
          await prompt?.prompt();
        }}>Install on this device</button>
      : <p>Use your browser’s install option. On iPhone, open Share in Safari and choose Add to Home Screen.</p>)}
    <p>Open Log online first. Offline sets stay in this browser until you reopen Barbell with a connection and sync.</p>
  </section>;
}
