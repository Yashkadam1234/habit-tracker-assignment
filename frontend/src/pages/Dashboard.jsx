import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import HabitCard from '../components/HabitCard';
import { getTimezoneOptions } from '../timezones';

export default function Dashboard() {
  const { user, logout, updateTimezone } = useAuth();
  const [habits, setHabits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const timezones = getTimezoneOptions();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { habits } = await api.listHabits();
      setHabits(habits);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createHabit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError('');
    try {
      await api.createHabit(name.trim(), description.trim());
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Habit Tracker</h1>
          <p className="muted">
            {user.email} · {user.timezone}
          </p>
        </div>
        <div className="header-actions">
          <button className="secondary" onClick={() => setShowSettings(true)}>
            Settings
          </button>
          <button className="secondary" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <form className="new-habit-form" onSubmit={createHabit}>
        <input
          type="text"
          placeholder="New habit name (e.g. Drink water)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Description (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <button type="submit" disabled={creating}>
          {creating ? 'Adding…' : 'Add habit'}
        </button>
      </form>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <p className="muted">Loading habits…</p>
      ) : habits.length === 0 ? (
        <div className="empty-state">
          <p>No habits yet. Add one above to start your first streak.</p>
        </div>
      ) : (
        <div className="habit-grid">
          {habits.map((habit) => (
            <HabitCard key={habit.id} habit={habit} onChanged={load} />
          ))}
        </div>
      )}

      {showSettings && (
        <SettingsModal
          currentTimezone={user.timezone}
          timezones={timezones}
          onClose={() => setShowSettings(false)}
          onSave={async (tz) => {
            await updateTimezone(tz);
            setShowSettings(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function SettingsModal({ currentTimezone, timezones, onClose, onSave }) {
  const [tz, setTz] = useState(currentTimezone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(tz);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Settings</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <form onSubmit={save}>
          {error && <div className="error-banner">{error}</div>}
          <label>
            Timezone
            <select value={tz} onChange={(e) => setTz(e.target.value)}>
              {timezones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
          <span className="field-hint">
            Changing this affects what counts as "today" going forward. Past check-ins keep the local day
            they were originally recorded on.
          </span>
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
