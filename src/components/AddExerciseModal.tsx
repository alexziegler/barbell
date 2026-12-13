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
  const [bodyweight, setBodyweight] = useState(false);
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');

  useEffect(() => {
    if (open) { setBodyweight(false); setName(''); setShortName(''); }
  }, [open]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = shortName.trim() || suggestShort(name);
    const ex = await createExercise({ name, is_bodyweight: bodyweight, short_name: s || null });
    onCreated(ex);
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>🏋️ Add Exercise</h3>
        <form onSubmit={submit} className="form-grid" autoComplete="off">
          <div className="form-field">
            <label>Exercise Name</label>
            <input
              autoFocus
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
            <label>Short Name (Optional)</label>
            <input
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
          <div className="form-actions">
            <button type="button" className="ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={!name.trim()}>
              {name.trim() ? 'Add Exercise' : 'Enter Exercise Name'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}