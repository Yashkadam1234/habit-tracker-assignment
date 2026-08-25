import { useState } from 'react';
import { api } from '../api';

function todayISODateLocal() {
  // Just used to bound the <input type="date"> max attribute using the
  // BROWSER's local day as a friendly UI hint. The server is the source
  // of truth and re-validates against the user's account timezone.
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

export default function BackfillModal({ habit, onClose, onDone }) {
  const [date, setDate] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!date) {
      setError('Pick a date');
      return;
    }
    setSubmitting(true);
    try {
      await api.checkIn(habit.id, date);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Backfill — {habit.name}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form onSubmit={onSubmit}>
          {error && <div className="error-banner">{error}</div>}
          <label>
            Date
            <input
              type="date"
              value={date}
              max={todayISODateLocal()}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
          <span className="field-hint">
            Created on {habit.createdLocalDate}. You can't backfill before that date, or into the future.
          </span>
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={submitting}>
              {submitting ? 'Saving…' : 'Log check-in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
