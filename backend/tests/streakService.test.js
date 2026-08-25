const { computeStreaks } = require('../src/services/streakService');

const TZ = 'Asia/Kolkata';

describe('computeStreaks', () => {
  test('no check-ins -> everything zero', () => {
    expect(computeStreaks([], TZ)).toEqual({ currentStreak: 0, longestStreak: 0, checkedInToday: false });
  });

  test('single check-in today -> current streak 1', () => {
    const now = new Date('2026-03-11T10:00:00Z'); // local Kolkata 2026-03-11
    const result = computeStreaks(['2026-03-11'], TZ, now);
    expect(result).toEqual({ currentStreak: 1, longestStreak: 1, checkedInToday: true });
  });

  test('duplicate local dates are de-duped defensively', () => {
    const now = new Date('2026-03-11T10:00:00Z');
    const result = computeStreaks(['2026-03-11', '2026-03-11', '2026-03-11'], TZ, now);
    expect(result.currentStreak).toBe(1);
    expect(result.longestStreak).toBe(1);
  });

  test('the assignment worked example: A, B, C (D is a duplicate of C, never stored)', () => {
    // local dates from the worked example: 2026-03-10, 2026-03-11, 2026-03-12
    const now = new Date('2026-03-12T18:00:00Z'); // still local 2026-03-12 in Kolkata
    const result = computeStreaks(['2026-03-10', '2026-03-11', '2026-03-12'], TZ, now);
    expect(result.currentStreak).toBe(3);
    expect(result.longestStreak).toBe(3);
    expect(result.checkedInToday).toBe(true);
  });

  test('streak continues if today not yet logged but yesterday was', () => {
    // now is local 2026-03-12, last check-in was local 2026-03-11
    const now = new Date('2026-03-12T04:00:00Z'); // Kolkata local: 2026-03-12 09:30
    const result = computeStreaks(['2026-03-09', '2026-03-10', '2026-03-11'], TZ, now);
    expect(result.currentStreak).toBe(3);
    expect(result.checkedInToday).toBe(false);
  });

  test('streak is broken if neither today nor yesterday was logged', () => {
    const now = new Date('2026-03-15T04:00:00Z');
    const result = computeStreaks(['2026-03-09', '2026-03-10', '2026-03-11'], TZ, now);
    expect(result.currentStreak).toBe(0);
    expect(result.longestStreak).toBe(3);
  });

  test('a gap in the middle breaks the run for longestStreak but keeps two separate runs', () => {
    const now = new Date('2026-03-20T04:00:00Z');
    const dates = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-10', '2026-03-11'];
    const result = computeStreaks(dates, TZ, now);
    expect(result.longestStreak).toBe(3); // Mar 1-3
    expect(result.currentStreak).toBe(0); // way past both runs
  });

  test('backfilling a date that bridges two runs extends the streak retroactively', () => {
    const now = new Date('2026-03-12T04:00:00Z');
    // before backfill: 03-10 and 03-12 only (a 1-day gap)
    const before = computeStreaks(['2026-03-10', '2026-03-12'], TZ, now);
    expect(before.currentStreak).toBe(1); // only today counts, 03-10 is isolated
    expect(before.longestStreak).toBe(1);

    // after backfilling 03-11, all three days are consecutive
    const after = computeStreaks(['2026-03-10', '2026-03-11', '2026-03-12'], TZ, now);
    expect(after.currentStreak).toBe(3);
    expect(after.longestStreak).toBe(3);
  });

  test('longest streak can exceed and outlive the current streak', () => {
    const now = new Date('2026-03-20T04:00:00Z');
    const dates = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-19', '2026-03-20'];
    const result = computeStreaks(dates, TZ, now);
    expect(result.longestStreak).toBe(5);
    expect(result.currentStreak).toBe(2);
  });

  test('works correctly across a DST transition in America/New_York', () => {
    const tz = 'America/New_York';
    const now = new Date('2026-03-09T15:00:00Z'); // local 2026-03-09 10am EDT (after spring-forward)
    const dates = ['2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09'];
    const result = computeStreaks(dates, tz, now);
    expect(result.currentStreak).toBe(4);
    expect(result.longestStreak).toBe(4);
  });
});
