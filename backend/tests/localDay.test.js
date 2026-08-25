const {
  utcInstantToLocalDate,
  todayLocalDate,
  isLocalDateInFuture,
  isLocalDateBefore,
  diffInLocalDays,
  shiftLocalDate,
  isValidTimezone,
} = require('../src/services/localDay');

describe('localDay - core conversion', () => {
  test('the four worked-example check-ins from the assignment', () => {
    // Asia/Kolkata is UTC+05:30
    const A = utcInstantToLocalDate('2026-03-10T14:30:00Z', 'Asia/Kolkata');
    const B = utcInstantToLocalDate('2026-03-11T10:30:00Z', 'Asia/Kolkata');
    const C = utcInstantToLocalDate('2026-03-11T21:30:00Z', 'Asia/Kolkata');
    const D = utcInstantToLocalDate('2026-03-12T17:30:00Z', 'Asia/Kolkata');

    expect(A).toBe('2026-03-10');
    expect(B).toBe('2026-03-11'); // 20h after A, different local day
    expect(C).toBe('2026-03-12'); // 11h after B, different local day
    expect(D).toBe('2026-03-12'); // 20h after C, SAME local day as C -> duplicate
  });

  test('two check-ins 20 hours apart can land on the same local day in a different timezone', () => {
    // In UTC itself, 14:30 -> next day 10:30 (20h later) IS a different day,
    // but shifting the instant slightly can land back on the same UTC day.
    const day1 = utcInstantToLocalDate('2026-03-10T02:00:00Z', 'UTC');
    const day2 = utcInstantToLocalDate('2026-03-10T21:00:00Z', 'UTC'); // 19h later, same UTC day
    expect(day1).toBe(day2);
  });
});

describe('localDay - validation helpers', () => {
  test('isValidTimezone accepts real IANA zones and rejects garbage', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Not/AZone')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
    expect(isValidTimezone(undefined)).toBe(false);
  });

  test('isLocalDateInFuture rejects tomorrow and accepts today/past', () => {
    const now = new Date('2026-03-11T10:00:00Z'); // local Kolkata: 2026-03-11 15:30
    expect(isLocalDateInFuture('2026-03-12', 'Asia/Kolkata', now)).toBe(true);
    expect(isLocalDateInFuture('2026-03-11', 'Asia/Kolkata', now)).toBe(false);
    expect(isLocalDateInFuture('2026-03-01', 'Asia/Kolkata', now)).toBe(false);
  });

  test('isLocalDateInFuture is timezone sensitive around a UTC day boundary', () => {
    // 2026-03-11T20:00:00Z is already 2026-03-12 local in Kolkata (+5:30)
    // but still 2026-03-11 local in New York (UTC-4/5).
    const now = new Date('2026-03-11T20:00:00Z');
    expect(isLocalDateInFuture('2026-03-12', 'Asia/Kolkata', now)).toBe(false); // today there
    expect(isLocalDateInFuture('2026-03-12', 'America/New_York', now)).toBe(true); // tomorrow there
  });

  test('isLocalDateBefore rejects dates earlier than the habit creation day', () => {
    expect(isLocalDateBefore('2026-03-09', '2026-03-10', 'Asia/Kolkata')).toBe(true);
    expect(isLocalDateBefore('2026-03-10', '2026-03-10', 'Asia/Kolkata')).toBe(false);
    expect(isLocalDateBefore('2026-03-11', '2026-03-10', 'Asia/Kolkata')).toBe(false);
  });
});

describe('localDay - day arithmetic', () => {
  test('diffInLocalDays counts whole calendar days, not 24h blocks', () => {
    expect(diffInLocalDays('2026-03-10', '2026-03-11', 'Asia/Kolkata')).toBe(1);
    expect(diffInLocalDays('2026-03-10', '2026-03-10', 'Asia/Kolkata')).toBe(0);
    expect(diffInLocalDays('2026-03-10', '2026-03-13', 'Asia/Kolkata')).toBe(3);
  });

  test('diffInLocalDays is correct across a DST "spring forward" boundary (23h day)', () => {
    // US DST 2026 starts 2026-03-08 (America/New_York). That local day is
    // only 23 hours long, but it must still count as exactly 1 calendar day.
    expect(diffInLocalDays('2026-03-07', '2026-03-08', 'America/New_York')).toBe(1);
    expect(diffInLocalDays('2026-03-08', '2026-03-09', 'America/New_York')).toBe(1);
  });

  test('diffInLocalDays is correct across a DST "fall back" boundary (25h day)', () => {
    // US DST 2026 ends 2026-11-01. That local day is 25 hours long.
    expect(diffInLocalDays('2026-10-31', '2026-11-01', 'America/New_York')).toBe(1);
    expect(diffInLocalDays('2026-11-01', '2026-11-02', 'America/New_York')).toBe(1);
  });

  test('shiftLocalDate moves by whole calendar days', () => {
    expect(shiftLocalDate('2026-03-10', 1, 'Asia/Kolkata')).toBe('2026-03-11');
    expect(shiftLocalDate('2026-03-10', -1, 'Asia/Kolkata')).toBe('2026-03-09');
    expect(shiftLocalDate('2026-01-01', -1, 'Asia/Kolkata')).toBe('2025-12-31');
  });

  test('todayLocalDate reflects the injected "now" per timezone', () => {
    const now = new Date('2026-03-11T20:00:00Z');
    expect(todayLocalDate('Asia/Kolkata', now)).toBe('2026-03-12');
    expect(todayLocalDate('America/New_York', now)).toBe('2026-03-11');
  });
});
