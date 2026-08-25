# Habit Tracker with Streaks

A fullstack habit tracker where users define habits, check in once per
**local day**, and see a server-computed `currentStreak` and
`longestStreak`. The whole point of the assignment is getting the
timezone semantics right, so this README leads with that.

**Stack:** Node.js / Express / SQLite (`better-sqlite3`) + Luxon on the
backend, React / Vite on the frontend, JWT auth, bcrypt password hashing.

---

## Where the local-day logic lives

Everything timezone-related is isolated in one file:
[`backend/src/services/localDay.js`](backend/src/services/localDay.js).
No other module — controllers, routes, the streak calculator — is allowed
to reason about offsets, DST, or "what day is it" directly. They only ever
pass around:

- **UTC instants** (`utc_instant`) — the raw moment something happened, always in UTC.
- **local-date strings** (`local_date`, `"YYYY-MM-DD"`) — the calendar day that instant belongs to, *in the owner's timezone at the moment it was recorded*.

That split is the core design decision:

> **A check-in stores both the UTC instant it happened at and the local
> day it counts for, computed once at write time.** Streak math never
> touches instants or hours again — it only ever compares `YYYY-MM-DD`
> strings using calendar-day arithmetic (via Luxon, which is DST-aware).

### Why this fixes the "20 hours apart" problem

Two check-ins 20 hours apart may or may not be the same local day —
`utcInstantToLocalDate()` is the one function that decides that, by
converting the UTC instant into the target IANA zone and formatting it as
`yyyy-LL-dd`. The assignment's worked example is encoded directly as a
test in `backend/tests/localDay.test.js`:

```
A  2026-03-10T14:30Z  -> Asia/Kolkata local 2026-03-10 20:00  -> "2026-03-10"
B  2026-03-11T10:30Z  -> local 2026-03-11 16:00 (20h after A) -> "2026-03-11"  (new day, streak=2)
C  2026-03-11T21:30Z  -> local 2026-03-12 03:00 (11h after B) -> "2026-03-12"  (new day, streak=3)
D  2026-03-12T17:30Z  -> local 2026-03-12 23:00 (20h after C) -> "2026-03-12"  (SAME day as C -> duplicate)
```

### One check-in per local day — enforced twice

1. **Application layer** (`habitController.createCheckin`): computes the
   target `local_date`, checks it's not in the future and not before the
   habit's `created_local_date`, then attempts the insert.
2. **Database layer** (`db.js`): `checkins` has
   `UNIQUE(habit_id, local_date)`. If two requests race (e.g. a double
   click, or two tabs), SQLite's constraint is the real backstop — the
   app layer just turns the resulting `SQLITE_CONSTRAINT` error into a
   friendly `409 Conflict`.

### Streak computation is a pure recompute, not an incremental counter

`backend/src/services/streakService.js` takes the *full sorted list* of a
habit's `local_date`s and derives both streaks from scratch:

- **`longestStreak`** — scan the sorted, de-duplicated dates; any gap of
  more than 1 calendar day breaks the run.
- **`currentStreak`** — walk backwards from "today" (or "yesterday" if
  today hasn't been logged yet — a streak isn't dead just because you
  haven't checked in *yet today*), counting consecutive days.

Recomputing from scratch on every read (rather than maintaining a running
counter) is what makes backfilling "just work": if you backfill a day
that bridges two previously-separate runs, the next computation
naturally sees one longer run. There's no special-case backfill code
path to keep in sync with the live check-in path.

### DST and other edge cases

Luxon's `DateTime` is timezone-aware, so a "23-hour day" (spring-forward)
or a "25-hour day" (fall-back) still counts as exactly **one calendar
day** in `diffInLocalDays()` / `shiftLocalDate()`, because those functions
do day-granularity arithmetic (`.plus({ days: n })`, `.diff(..., 'days')`)
on zoned `DateTime`s rather than raw millisecond math. This is covered by
tests in `backend/tests/localDay.test.js` using the actual 2026 US DST
transition dates (Mar 8 and Nov 1).

### Timezone changes after signup (bonus)

Users can update their timezone from **Settings**. This does **not**
retroactively rewrite `local_date` on existing check-ins — each one keeps
the local day it was recorded on, evaluated in whichever timezone was
active *at that moment*. Only future check-ins and future streak
evaluations use the new timezone. This is a deliberate choice: silently
rewriting history would make streaks non-deterministic and could
duplicate or erase days depending on the direction of the timezone shift.
The tradeoff is documented here rather than hidden.

---

## Project layout

```
backend/
  src/
    services/localDay.js       <- all timezone logic (pure, unit-tested)
    services/streakService.js  <- pure streak computation (unit-tested)
    controllers/                authController.js, habitController.js
    middleware/                 auth.js (JWT), errorHandler.js
    routes/                     auth.js, habits.js
    db.js                       SQLite schema ("migration") + connection
    server.js                   Express app
  tests/                        Jest unit + supertest integration tests
frontend/
  src/
    pages/                      Login, Register, Dashboard
    components/                 HabitCard, BackfillModal, CheckInHistory
    context/AuthContext.jsx     auth state, token storage
    api.js                      fetch wrapper
docker-compose.yml
```

## API

All `/api/habits*` routes require `Authorization: Bearer <token>`.

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/register` | `{ email, password, timezone }` |
| POST | `/api/auth/login` | `{ email, password }` |
| GET | `/api/auth/me` | current user |
| PATCH | `/api/auth/me/timezone` | `{ timezone }` |
| GET | `/api/habits` | list habits with computed streaks |
| POST | `/api/habits` | `{ name, description? }` |
| PATCH | `/api/habits/:id` | update name/description |
| DELETE | `/api/habits/:id` | delete habit (cascades check-ins) |
| POST | `/api/habits/:id/checkins` | `{}` for today, or `{ localDate: "YYYY-MM-DD" }` to backfill |
| GET | `/api/habits/:id/checkins?page=&pageSize=` | paginated history |
| DELETE | `/api/habits/:id/checkins/:checkinId` | remove a check-in |

Errors are JSON: `{ "error": "message" }`, with the appropriate HTTP
status (`400` validation, `401` auth, `403` not your habit, `404` not
found, `409` duplicate check-in).

---

## Setup

### Option A — Docker Compose (recommended)

```bash
docker compose up --build
```

- Backend: http://localhost:4000
- Frontend: http://localhost:5173

Set a real `JWT_SECRET` via an `.env` file at the repo root (compose reads
`JWT_SECRET` from the environment) before deploying anywhere real:

```
JWT_SECRET=some-long-random-string
```

### Option B — run locally

**Backend**

```bash
cd backend
cp .env.example .env      # then edit JWT_SECRET
npm install
npm run dev                # http://localhost:4000
```

**Frontend** (new terminal)

```bash
cd frontend
cp .env.example .env
npm install
npm run dev                # http://localhost:5173
```

### Tests

```bash
cd backend
npm test
```

Covers: the assignment's worked example, DST edge cases, duplicate
same-day check-ins, future-date rejection, backfill-before-creation
rejection, backfill-recomputes-streak, and cross-user ownership checks
(via supertest against a throwaway SQLite file).

---

## Notable decisions / tradeoffs

- **SQLite over Postgres/Mongo**: zero external services to stand up for
  a take-home, while `UNIQUE(habit_id, local_date)` still gives real
  database-level enforcement of the one-check-in-per-day rule.
- **No ORM**: raw SQL via `better-sqlite3` keeps the schema and the
  unique-constraint enforcement fully visible in one file (`db.js`)
  rather than behind a migration DSL.
- **Recompute-on-read streaks**: simpler and provably correct after any
  mutation (backfill, delete) at the cost of an O(n) scan per habit per
  request. Fine at habit-tracker scale; would add a materialized/cached
  streak column with invalidation if this needed to scale to huge
  history sizes.
- **Frontend never computes streak state**: `HabitCard` only renders
  `currentStreak` / `longestStreak` / `checkedInToday` exactly as the API
  returns them — the "check in" button disables itself based on
  `checkedInToday` from the server, not client-side date math.

 
 # #   S u b m i s s i o n   n o t e s 
 
 S u b m i t t e d   a s   a   P R   f r o m   \  e a t u r e / h a b i t - t r a c k e r \   i n t o   \ m a i n \   p e r   t h e   a s s i g n m e n t   i n s t r u c t i o n s .  
 