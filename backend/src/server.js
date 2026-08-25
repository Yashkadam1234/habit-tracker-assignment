require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const habitRoutes = require('./routes/habits');
const { errorHandler } = require('./middleware/errorHandler');

if (!process.env.JWT_SECRET) {
  // eslint-disable-next-line no-console
  console.warn('WARNING: JWT_SECRET is not set. Copy .env.example to .env and set a real secret.');
}

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/habits', habitRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

const PORT = process.env.PORT || 4000;

if (require.main === module) {
  app.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Habit Tracker API listening on port ${PORT}`);
  });
}

module.exports = app;
