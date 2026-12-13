import { Undo2 } from 'lucide-react';

export default function UndoNotice({ label, busy, onUndo }: {
  label: string | null; busy: boolean; onUndo: () => void;
}) {
  if (!label) return null;
  return <div className="undo-notice">
    <span role="status">{label}</span>
    <button className="ghost" disabled={busy} onClick={onUndo}><Undo2 size={16} /> Undo</button>
  </div>;
}
