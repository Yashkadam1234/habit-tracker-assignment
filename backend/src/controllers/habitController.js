const db = require('../db');
const { ApiError } = require('../middleware/errorHandler');
const {
  todayLocalDate,
  utcInstantToLocalDate,
  isLocalDateInFuture,
  isLocalDateBefore,
} = require('../services/localDay');
const { computeStreaks } = require('../services/streakService');

function getOwnedHabitOrThrow(habitId, userId) {
  const habit = db.prepare('SELECT * FROM habits WHERE id = ?').get(habitId);
  if (!habit) throw new ApiError(404, 'Habit not found');
  if (habit.owner_id !== userId) throw new ApiError(403, 'You do not own this habit');
  return habit;
}

function habitWithStreaks(habit, timezone) {
  const rows = db
    .prepare('SELECT local_date FROM checkins WHERE habit_id = ? ORDER BY local_date ASC')
    .all(habit.id);
  const localDates = rows.map((r) => r.local_date);
  const { currentStreak, longestStreak, checkedInToday } = computeStreaks(localDates, timezone);

  return {
    id: habit.id,
    name: habit.name,
    description: habit.description,
    createdAt: habit.created_at,
    createdLocalDate: habit.created_local_date,
    currentStreak,
    longestStreak,
    checkedInToday,
    totalCheckins: localDates.length,
  };
}

async function listHabits(req, res, next) {
  try {
    const timezone = req.user.timezone;
    const habits = db
      .prepare('SELECT * FROM habits WHERE owner_id = ? ORDER BY created_at DESC')
      .all(req.user.id);
    res.json({ habits: habits.map((h) => habitWithStreaks(h, timezone)) });
  } catch (err) {
    next(err);
  }
}

async function createHabit(req, res, next) {
  try {
    const { name, description } = req.body || {};
    if (!name || !String(name).trim()) {
      throw new ApiError(400, 'Habit name is required');
    }
    const timezone = req.user.timezone;
    const createdLocalDate = todayLocalDate(timezone);

    const info = db
      .prepare('INSERT INTO habits (owner_id, name, description, created_local_date) VALUES (?, ?, ?, ?)')
      .run(req.user.id, String(name).trim(), description ? String(description).trim() : null, createdLocalDate);

    const habit = db.prepare('SELECT * FROM habits WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ habit: habitWithStreaks(habit, timezone) });
  } catch (err) {
    next(err);
  }
}

async function updateHabit(req, res, next) {
  try {
    const habit = getOwnedHabitOrThrow(req.params.id, req.user.id);
    const { name, description } = req.body || {};
    const nextName = name !== undefined ? String(name).trim() : habit.name;
    if (!nextName) throw new ApiError(400, 'Habit name cannot be empty');
    const nextDescription = description !== undefined ? String(description).trim() || null : habit.description;

    db.prepare('UPDATE habits SET name = ?, description = ? WHERE id = ?').run(nextName, nextDescription, habit.id);
    const updated = db.prepare('SELECT * FROM habits WHERE id = ?').get(habit.id);
    res.json({ habit: habitWithStreaks(updated, req.user.timezone) });
  } catch (err) {
    next(err);
  }
}

async function deleteHabit(req, res, next) {
  try {
    const habit = getOwnedHabitOrThrow(req.params.id, req.user.id);
    db.prepare('DELETE FROM habits WHERE id = ?').run(habit.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

/**
 * POST /habits/:id/checkins
 * Body: { localDate?: "YYYY-MM-DD" }  -- omit for "check in for today"
 *
 * This is the single write path where the one-per-local-day rule is
 * enforced, both at the application layer (clear error messages) and at
 * the database layer (UNIQUE(habit_id, local_date) constraint) so the
 * guarantee holds even under a race of two simultaneous requests.
 */
async function createCheckin(req, res, next) {
  try {
    const habit = getOwnedHabitOrThrow(req.params.id, req.user.id);
    const timezone = req.user.timezone;
    const now = new Date();

    const { localDate } = req.body || {};
    let targetLocalDate;
    let utcInstant;

    if (localDate === undefined || localDate === null || localDate === '') {
      // "Check in for today" — the instant IS now, local day derived from it.
      utcInstant = now.toISOString();
      targetLocalDate = utcInstantToLocalDate(utcInstant, timezone);
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
        throw new ApiError(400, 'localDate must be in YYYY-MM-DD format');
      }
      targetLocalDate = localDate;
      // For a backfilled day we still record a real UTC instant (the
      // moment the backfill was submitted) — local_date is what drives
      // streak logic, utc_instant is just an audit trail of when the
      // record was created.
      utcInstant = now.toISOString();

      if (isLocalDateInFuture(targetLocalDate, timezone, now)) {
        throw new ApiError(400, 'Cannot check in for a date in the future');
      }
      if (isLocalDateBefore(targetLocalDate, habit.created_local_date, timezone)) {
        throw new ApiError(400, 'Cannot check in for a date before the habit was created');
      }
    }

    try {
      db.prepare('INSERT INTO checkins (habit_id, utc_instant, local_date) VALUES (?, ?, ?)').run(
        habit.id,
        utcInstant,
        targetLocalDate
      );
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        throw new ApiError(409, `Habit already has a check-in for ${targetLocalDate}`);
      }
      throw err;
    }

    const updatedHabit = db.prepare('SELECT * FROM habits WHERE id = ?').get(habit.id);
    res.status(201).json({ habit: habitWithStreaks(updatedHabit, timezone) });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /habits/:id/checkins?page=1&pageSize=30
 * Paginated history, most recent local day first.
 */
async function listCheckins(req, res, next) {
  try {
    const habit = getOwnedHabitOrThrow(req.params.id, req.user.id);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 30));
    const offset = (page - 1) * pageSize;

    const total = db.prepare('SELECT COUNT(*) AS c FROM checkins WHERE habit_id = ?').get(habit.id).c;
    const rows = db
      .prepare('SELECT id, local_date, utc_instant FROM checkins WHERE habit_id = ? ORDER BY local_date DESC LIMIT ? OFFSET ?')
      .all(habit.id, pageSize, offset);

    res.json({
      checkins: rows.map((r) => ({ id: r.id, localDate: r.local_date, utcInstant: r.utc_instant })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
}

async function deleteCheckin(req, res, next) {
  try {
    const habit = getOwnedHabitOrThrow(req.params.id, req.user.id);
    const checkin = db.prepare('SELECT * FROM checkins WHERE id = ? AND habit_id = ?').get(req.params.checkinId, habit.id);
    if (!checkin) throw new ApiError(404, 'Check-in not found');
    db.prepare('DELETE FROM checkins WHERE id = ?').run(checkin.id);
    const updatedHabit = db.prepare('SELECT * FROM habits WHERE id = ?').get(habit.id);
    res.json({ habit: habitWithStreaks(updatedHabit, req.user.timezone) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listHabits,
  createHabit,
  updateHabit,
  deleteHabit,
  createCheckin,
  listCheckins,
  deleteCheckin,
};
