// modules/auth/requireAuth.js
module.exports = function requireAuth(req, res, next) {
  if (req.session && req.session.user && req.session.user.nombre) return next();
  return res.redirect('/auth/login');
};
