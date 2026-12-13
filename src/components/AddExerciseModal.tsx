import Modal from './Modal';
import type { Exercise } from '../types';
import { useEffect, useState } from 'react';
import { createExercise } from '../lib/api';

function suggestShort(name: string) {
  const n = name.trim();
  if (!n) return '';
  const specials: Record<string, string> = {
    'deadlift': 'DL', 'bench press': 'BP', 'press': 'P',
    'back squat': 'BS', 'squat': 'SQ', 'chin-up': 'CU', 'pull-up': 'PU', 'dip': 'D',
  };
  const key = n.toLowerCase();
  if (specials[key]) return specials[key];
  const parts = n
    .replace(/[()]/g, ' ')       // remove parentheses
    .split(/[^\p{L}\p{N}]+/u)    // split by non-word
    .filter(Boolean);
  const acronym = parts.slice(0, 3).map(w => w[0]!.toUpperCase()).join('');
  return acronym || n.slice(0, 3).toUpperCase();
}

export default function AddExerciseModal({
  open, onClose, onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (ex: Exercise) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [bodyweight, setBodyweight] = useState(false);
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');

  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    if (open) { setBodyweight(false); setName(''); setShortName(''); }
  }, [open]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = shortName.trim() || suggestShort(name);
    if (busy) return;
    setBusy(true);
    try {
      const ex = await createExercise({ name, is_bodyweight: bodyweight, short_name: s || null });
      await onCreated(ex);
      onClose();
    } catch {
      setError('Could not confirm the exercise. Check your connection and exercise list.');
    } finally { setBusy(false); }
  };

  return (
    <Modal title="Add exercise" busy={busy} onClose={onClose}>
        <form onSubmit={submit} className="form-grid" autoComplete="off">
          <div className="form-field">
            <label htmlFor="modal-exercise">Exercise Name</label>
            <input id="modal-exercise"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!shortName) setShortName(suggestShort(e.target.value));
              }}
              placeholder="e.g., Front squat, Deadlift, Bench press"
              required
              autoComplete="new-password"
            />
          </div>
          
          <div className="form-field">
            <label htmlFor="modal-short">Short Name (Optional)</label>
            <input id="modal-short"
              value={shortName}
              onChange={(e) => setShortName(e.target.value.toUpperCase())}
              placeholder="e.g., FS, DL, BP"
              maxLength={8}
              autoComplete="new-password"
            />
            <small>
              Used for compact display in tables and badges. 
              {shortName ? ` Will be saved as: "${shortName}"` : ''}
            </small>
          </div>
          
          <label><input type="checkbox" checked={bodyweight}
            onChange={event => setBodyweight(event.target.checked)} /> Bodyweight exercise</label>
          {error && <span className="input-error" role="alert">{error}</span>}
          <div className="form-actions">
            <button type="button" className="ghost" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={busy || !name.trim()}>
              {name.trim() ? 'Add Exercise' : 'Enter Exercise Name'}
            </button>
          </div>
        </form>
    </Modal>
  );
}