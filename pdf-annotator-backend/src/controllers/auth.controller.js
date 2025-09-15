const { validationResult } = require('express-validator');
const User = require('../models/user.model');
const jwtService = require('../services/jwt.service');

exports.signup = async (req, res, next) => {
  try {

    console.log('[SIGNUP] body:', req.body);

    // Validate the request
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      // Map to user-friendly message
      const msgs = errors.array().map(e => `${e.param}: ${e.msg}`);
      return res.status(400).json({ message: msgs.join('; '), errors: errors.array() });
    }

    // Normalize and extract fields
    let { name, email, password } = req.body;
    name = (typeof name === 'string') ? name.trim() : '';
    email = (typeof email === 'string') ? email.trim().toLowerCase() : '';

    if (!name || name.length < 2) return res.status(400).json({ message: 'Name must be at least 2 characters' });
    if (!email) return res.status(400).json({ message: 'Email is required' });
    if (!password || password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: 'Email already registered' });

    // Create user
    const user = new User({ name, email });
    await user.setPassword(password);
    await user.save();

    const token = jwtService.sign({ userId: user._id, email: user.email });
    res.json({ user: { id: user._id, name: user.name, email: user.email }, token });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    const ok = await user.comparePassword(password);
    if (!ok) return res.status(400).json({ message: 'Invalid credentials' });

    const token = jwtService.sign({ userId: user._id, email: user.email });
    res.json({ user: { id: user._id, name: user.name, email: user.email }, token });
  } catch (err) {
    next(err);
  }
};

// protected route for testing - expects auth middleware to have been applied if used
exports.me = async (req, res, next) => {
  try {
    // Accepts token in Authorization header; verify if present
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return res.status(401).json({ message: 'No token' });
    const token = authHeader.split(' ')[1];
    const payload = jwtService.verify(token);
    res.json({ userId: payload.userId, email: payload.email });
  } catch (err) {
    return res.status(401).json({ message: 'Invalid token' });
  }
};
