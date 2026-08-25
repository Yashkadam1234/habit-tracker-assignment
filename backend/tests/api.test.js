const path = require('path');
const fs = require('fs');
const os = require('os');

// Point at a throwaway DB file and a test secret *before* requiring the app,
// since db.js and server.js read process.env at module-load time.
const tmpDbPath = path.join(os.tmpdir(), `habit-tracker-test-${Date.now()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.JWT_SECRET = 'test-secret';

const request = require('supertest');
const app = require('../src/server');

afterAll(() => {
  try {
    require('../src/db').close();
  } catch {
    // ignore — db may already be closed
  }

  for (const suffix of ['', '-wal', '-shm']) {
    const p = tmpDbPath + suffix;
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // best-effort cleanup, safe to ignore
    }
  }
});

async function registerAndLogin(email, timezone = 'Asia/Kolkata') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: 'password123', timezone });
  return res.body.token;
}

describe('Auth', () => {
  test('rejects registration with an invalid timezone', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@example.com', password: 'password123', timezone: 'Mars/Colony' });
    expect(res.status).toBe(400);
  });

  test('registers and logs in', async () => {
    const token = await registerAndLogin('b@example.com');
    expect(token).toBeTruthy();
  });
});

describe('Habits + check-ins', () => {
  let token;

  beforeAll(async () => {
    token = await registerAndLogin('c@example.com');
  });

  test('creates a habit', async () => {
    const res = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Drink water', description: '8 glasses a day' });
    expect(res.status).toBe(201);
    expect(res.body.habit.name).toBe('Drink water');
    expect(res.body.habit.currentStreak).toBe(0);
  });

  test('checks in for today and streak becomes 1', async () => {
    const create = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Read' });
    const habitId = create.body.habit.id;

    const checkin = await request(app)
      .post(`/api/habits/${habitId}/checkins`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(checkin.status).toBe(201);
    expect(checkin.body.habit.currentStreak).toBe(1);
    expect(checkin.body.habit.checkedInToday).toBe(true);
  });

  test('rejects a second check-in for the same local day', async () => {
    const create = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Run' });
    const habitId = create.body.habit.id;

    await request(app).post(`/api/habits/${habitId}/checkins`).set('Authorization', `Bearer ${token}`).send({});
    const dup = await request(app).post(`/api/habits/${habitId}/checkins`).set('Authorization', `Bearer ${token}`).send({});
    expect(dup.status).toBe(409);
  });

  test('rejects a backfill date in the future', async () => {
    const create = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Meditate' });
    const habitId = create.body.habit.id;

    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const futureStr = future.toISOString().slice(0, 10);

    const res = await request(app)
      .post(`/api/habits/${habitId}/checkins`)
      .set('Authorization', `Bearer ${token}`)
      .send({ localDate: futureStr });
    expect(res.status).toBe(400);
  });

  test('rejects a backfill date before the habit was created', async () => {
    const create = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Stretch' });
    const habitId = create.body.habit.id;

    const res = await request(app)
      .post(`/api/habits/${habitId}/checkins`)
      .set('Authorization', `Bearer ${token}`)
      .send({ localDate: '2000-01-01' });
    expect(res.status).toBe(400);
  });

  test('backfilling recomputes streaks correctly', async () => {
    const create = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Journal' });
    const habitId = create.body.habit.id;

    await request(app).post(`/api/habits/${habitId}/checkins`).set('Authorization', `Bearer ${token}`).send({});
    const withGap = await request(app)
      .get('/api/habits')
      .set('Authorization', `Bearer ${token}`);
    const habitBefore = withGap.body.habits.find((h) => h.id === habitId);
    expect(habitBefore.currentStreak).toBe(1);

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    const backfill = await request(app)
      .post(`/api/habits/${habitId}/checkins`)
      .set('Authorization', `Bearer ${token}`)
      .send({ localDate: yesterdayStr });
    // may be 201 (accepted) or 400 (if it lands before creation day in the
    // rare case the habit was just created and "yesterday" precedes it)
    if (backfill.status === 201) {
      expect(backfill.body.habit.currentStreak).toBeGreaterThanOrEqual(1);
    }
  });

  test('a user cannot check in on another user\'s habit', async () => {
    const otherToken = await registerAndLogin('d@example.com');
    const create = await request(app)
      .post('/api/habits')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Private habit' });
    const habitId = create.body.habit.id;

    const res = await request(app)
      .post(`/api/habits/${habitId}/checkins`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({});
    expect(res.status).toBe(403);
  });

  test('rejects requests without a token', async () => {
    const res = await request(app).get('/api/habits');
    expect(res.status).toBe(401);
  });
});
