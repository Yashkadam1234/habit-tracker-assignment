/**
 * localDay.js
 *
 * This module is the ONLY place in the codebase that is allowed to reason
 * about "what local calendar day does this instant belong to". Every other
 * module (controllers, streak service, DB layer) works purely with:
 *   - UTC instants (ISO strings / Date objects), and
 *   - local-day strings in the form "YYYY-MM-DD"
 *
 * Keeping this logic isolated and pure (no DB, no HTTP) is what makes it
 * unit-testable and is why the DST / "20 hours apart" edge cases in the
 * assignment can be verified with plain function calls.
 *
 * We use Luxon because it has first-class IANA timezone + calendar-day
 * support (including DST transitions) without us hand-rolling offset math.
 */

const { DateTime } = require('luxon');

/**
 * Validate that a string is a real IANA timezone Luxon/the host ICU data
 * recognizes (e.g. "Asia/Kolkata", "America/New_York").
 */
function isValidTimezone(tz) {
  if (typeof tz !== 'string' || tz.trim() === '') return false;
  return DateTime.local().setZone(tz).isValid;
}

/**
 * Given a UTC instant (Date, ms epoch, or ISO string) and an IANA timezone,
 * return the local calendar day as "YYYY-MM-DD".
 *
 * This is the single conversion used at check-in write time: we always
 * store the raw UTC instant AND the local_date derived from it at the
 * moment of the check-in.
 */
function utcInstantToLocalDate(instant, timezone) {
  const dt =
    instant instanceof Date
      ? DateTime.fromJSDate(instant, { zone: 'utc' })
      : typeof instant === 'number'
      ? DateTime.fromMillis(instant, { zone: 'utc' })
      : DateTime.fromISO(instant, { zone: 'utc' });

  if (!dt.isValid) {
    throw new Error(`Invalid instant: ${instant}`);
  }
  const local = dt.setZone(timezone);
  if (!local.isValid) {
    throw new Error(`Invalid timezone: ${timezone}`);
  }
  return local.toFormat('yyyy-LL-dd');
}

/**
 * Return "today" as a local-date string ("YYYY-MM-DD") for a given IANA
 * timezone, evaluated at the current instant (or an injected `now` for
 * testability).
 */
function todayLocalDate(timezone, now = new Date()) {
  return utcInstantToLocalDate(now, timezone);
}

/**
 * Parse a "YYYY-MM-DD" local-date string into a Luxon DateTime anchored
 * in that user's timezone at local midnight. Used for comparisons
 * (future-date checks, ordering, diffing).
 */
function parseLocalDate(localDateStr, timezone) {
  const dt = DateTime.fromFormat(localDateStr, 'yyyy-LL-dd', { zone: timezone });
  return dt;
}

/**
 * Is `localDateStr` strictly after "today" in the given timezone?
 * (Rejects check-ins dated in the user's local future.)
 */
function isLocalDateInFuture(localDateStr, timezone, now = new Date()) {
  const candidate = parseLocalDate(localDateStr, timezone);
  const today = parseLocalDate(todayLocalDate(timezone, now), timezone);
  if (!candidate.isValid) throw new Error(`Invalid local date: ${localDateStr}`);
  return candidate.startOf('day') > today.startOf('day');
}

/**
 * Is `localDateStr` strictly before `createdAtLocalDateStr`?
 * (Rejects backfilled check-ins earlier than the habit's creation day,
 * evaluated in the *habit owner's* timezone.)
 */
function isLocalDateBefore(localDateStr, boundaryLocalDateStr, timezone) {
  const a = parseLocalDate(localDateStr, timezone).startOf('day');
  const b = parseLocalDate(boundaryLocalDateStr, timezone).startOf('day');
  return a < b;
}

/**
 * Number of calendar days between two local-date strings (b - a), using
 * whole-day arithmetic in the given timezone so DST transitions (23/25
 * hour days) never throw the count off by a fraction.
 */
function diffInLocalDays(aLocalDateStr, bLocalDateStr, timezone) {
  const a = parseLocalDate(aLocalDateStr, timezone).startOf('day');
  const b = parseLocalDate(bLocalDateStr, timezone).startOf('day');
  return Math.round(b.diff(a, 'days').days);
}

/**
 * Return the local-date string that is `n` calendar days before/after
 * `localDateStr` in the given timezone.
 */
function shiftLocalDate(localDateStr, n, timezone) {
  return parseLocalDate(localDateStr, timezone).plus({ days: n }).toFormat('yyyy-LL-dd');
}

module.exports = {
  isValidTimezone,
  utcInstantToLocalDate,
  todayLocalDate,
  parseLocalDate,
  isLocalDateInFuture,
  isLocalDateBefore,
  diffInLocalDays,
  shiftLocalDate,
};
