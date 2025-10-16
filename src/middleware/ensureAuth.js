export function ensureAuth(req, res, next) {
  // Passport adds isAuthenticated()
  if (req.isAuthenticated && req.isAuthenticated()) return next();

  // remember where we were trying to go
  req.session.returnTo = req.originalUrl;
  return res.redirect('/login');
}
