const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  listHabits,
  createHabit,
  updateHabit,
  deleteHabit,
  createCheckin,
  listCheckins,
  deleteCheckin,
} = require('../controllers/habitController');

const router = express.Router();

router.use(requireAuth);

router.get('/', listHabits);
router.post('/', createHabit);
router.patch('/:id', updateHabit);
router.delete('/:id', deleteHabit);

router.post('/:id/checkins', createCheckin);
router.get('/:id/checkins', listCheckins);
router.delete('/:id/checkins/:checkinId', deleteCheckin);

module.exports = router;
