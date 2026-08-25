const express = require('express');
const { register, login, me, updateTimezone } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', requireAuth, me);
router.patch('/me/timezone', requireAuth, updateTimezone);

module.exports = router;
