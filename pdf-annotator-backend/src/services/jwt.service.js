const jwt = require('jsonwebtoken');
const config = require('../config');

function sign(payload) {
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES_IN });
}

function verify(token) {
  return jwt.verify(token, config.JWT_SECRET);
}

module.exports = { sign, verify };
