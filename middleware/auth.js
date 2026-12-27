const jwt = require('jsonwebtoken');
const { User } = require('../models');
async function authenticate(req, res, next) {
  try {
    const cookie = (req.get('cookie') || '').split(';').map(part => part.trim()).find(part => part.startsWith('meditrack='));
    const token = req.cookies?.meditrack || (cookie ? decodeURIComponent(cookie.slice('meditrack='.length)) : '') || (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ success: false, message: 'Sign in is required.', code: 'UNAUTHENTICATED' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) return res.status(401).json({ success: false, message: 'This account is unavailable.', code: 'UNAUTHENTICATED' });
    req.user = user; next();
  } catch (error) { next(error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError' ? Object.assign(new Error('Session is invalid or expired.'), { status: 401, code: 'INVALID_TOKEN' }) : error); }
}
const allow = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ success: false, message: 'You do not have permission to perform this action.', code: 'FORBIDDEN' });
module.exports = { authenticate, allow };
