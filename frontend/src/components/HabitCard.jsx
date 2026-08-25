import { useState } from 'react';
import { api } from '../api';
import BackfillModal from './BackfillModal';
import CheckInHistory from './CheckInHistory';

export default function HabitCard({ habit, onChanged }) {
  const [error, setError] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [showBackfill, setShowBackfill] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const checkInToday = async () => {
    setError('');
    setCheckingIn(true);
    try {
      await api.checkIn(habit.id);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setCheckingIn(false);
    }
  };

  const remove = async () => {
    try {
      await api.deleteHabit(habit.id);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="habit-card">
      <div className="habit-card-top">
        <div>
          <h3>{habit.name}</h3>
          {habit.description && <p className="habit-description">{habit.description}</p>}
        </div>
        <button className="link-button danger" onClick={() => setConfirmDelete(true)}>
          Delete
        </button>
      </div>

      <div className="streak-row">
        <div className="streak-pill current">
          <span className="streak-number">{habit.currentStreak}</span>
          <span className="streak-label">current streak</span>
        </div>
        <div className="streak-pill longest">
          <span className="streak-number">{habit.longestStreak}</span>
          <span className="streak-label">longest streak</span>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="habit-actions">
        <button
          className={habit.checkedInToday ? 'checked' : 'primary'}
          onClick={checkInToday}
          disabled={checkingIn || habit.checkedInToday}
        >
          {habit.checkedInToday ? '✓ Done today' : checkingIn ? 'Checking in…' : 'Check in for today'}
        </button>
        <button className="secondary" onClick={() => setShowBackfill(true)}>
          Backfill
        </button>
        <button className="secondary" onClick={() => setShowHistory(true)}>
          History
        </button>
      </div>

      {confirmDelete && (
        <div className="modal-backdrop" onClick={() => setConfirmDelete(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Delete "{habit.name}"?</h2>
            <p className="muted">This will permanently remove the habit and all of its check-ins.</p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button className="danger-solid" onClick={remove}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {showBackfill && (
        <BackfillModal
          habit={habit}
          onClose={() => setShowBackfill(false)}
          onDone={() => {
            setShowBackfill(false);
            onChanged();
          }}
        />
      )}

      {showHistory && (
        <CheckInHistory habit={habit} onClose={() => setShowHistory(false)} onChanged={onChanged} />
      )}
    </div>
  );
}
