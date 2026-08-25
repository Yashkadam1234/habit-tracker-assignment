import { useEffect, useState, useCallback } from 'react';
import { api } from '../api';

export default function CheckInHistory({ habit, onChanged, onClose }) {
  const [checkins, setCheckins] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listCheckins(habit.id, page, 10);
      setCheckins(data.checkins);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [habit.id, page]);

  useEffect(() => {
    load();
  }, [load]);

  const removeCheckin = async (checkinId) => {
    try {
      await api.deleteCheckin(habit.id, checkinId);
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal history-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>History — {habit.name}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {loading ? (
          <p className="muted">Loading…</p>
        ) : checkins.length === 0 ? (
          <p className="muted">No check-ins yet.</p>
        ) : (
          <ul className="history-list">
            {checkins.map((c) => (
              <li key={c.id}>
                <span>{c.localDate}</span>
                <button className="link-button danger" onClick={() => removeCheckin(c.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="pagination">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ← Prev
            </button>
            <span>
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
