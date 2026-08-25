/**
 * streakService.js
 *
 * Pure streak computation over a list of local-date strings for a single
 * habit. Never touches the DB or HTTP layer directly — it is handed
 * already-fetched local_date rows plus the owner's timezone and "now",
 * which makes it trivially unit-testable and independently correct of
 * how the data was persisted.
 *
 * Rules (per the assignment):
 *  - currentStreak = number of consecutive local days ending TODAY
 *    (in the user's timezone), OR ending YESTERDAY if today has no
 *    check-in yet (so a streak isn't considered "broken" until the
 *    local day actually ends without a check-in).
 *  - longestStreak = longest run of consecutive local days anywhere
 *    in the habit's history.
 *  - Backfilling a past date must be able to change both numbers,
 *    since it can bridge or extend existing runs — this is achieved
 *    simply by recomputing from the full sorted set every time rather
 *    than trying to incrementally patch a stored streak counter.
 */

const { todayLocalDate, diffInLocalDays, shiftLocalDate } = require('./localDay');

/**
 * @param {string[]} localDates - unsorted, possibly-duplicate local_date
 *   strings ("YYYY-MM-DD") for one habit. In practice these come from a
 *   DB column that already has a UNIQUE(habit_id, local_date) constraint,
 *   but this function defensively de-dupes anyway.
 * @param {string} timezone - the habit owner's IANA timezone.
 * @param {Date} [now] - injectable for tests.
 * @returns {{ currentStreak: number, longestStreak: number, checkedInToday: boolean }}
 */
function computeStreaks(localDates, timezone, now = new Date()) {
  const unique = Array.from(new Set(localDates)).sort(); // "YYYY-MM-DD" sorts lexicographically = chronologically

  if (unique.length === 0) {
    return { currentStreak: 0, longestStreak: 0, checkedInToday: false };
  }

  // ---- longest streak: scan sorted unique dates, break on any gap > 1 day
  let longest = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i++) {
    const gap = diffInLocalDays(unique[i - 1], unique[i], timezone);
    if (gap === 1) {
      run += 1;
    } else if (gap === 0) {
      // shouldn't happen post de-dupe, but guard anyway
      continue;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
  }

  // ---- current streak: walk backwards from "today" (or "yesterday")
  const today = todayLocalDate(timezone, now);
  const dateSet = new Set(unique);

  let anchor;
  let checkedInToday = dateSet.has(today);
  if (checkedInToday) {
    anchor = today;
  } else {
    const yesterday = shiftLocalDate(today, -1, timezone);
    if (dateSet.has(yesterday)) {
      anchor = yesterday;
    } else {
      // Neither today nor yesterday logged -> streak is broken.
      return { currentStreak: 0, longestStreak: longest, checkedInToday: false };
    }
  }

  let current = 0;
  let cursor = anchor;
  while (dateSet.has(cursor)) {
    current += 1;
    cursor = shiftLocalDate(cursor, -1, timezone);
  }

  return { currentStreak: current, longestStreak: longest, checkedInToday };
}

module.exports = { computeStreaks };
