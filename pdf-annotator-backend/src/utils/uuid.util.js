const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/auth.controller');

const router = express.Router();

router.post('/signup',
  body('name').isLength({ min: 2 }),
  body('email').isEmail(),
  body('password').isLength({ min: 6 }),
  authController.signup
);

router.post('/login',
  body('email').isEmail(),
  body('password').exists(),
  authController.login
);

router.get('/me', authController.me); // For testing; this route reads token in header in controller

module.exports = router;
