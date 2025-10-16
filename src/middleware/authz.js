export function ensureWorkspaceAdmin(req, res, next) {
  if (!req.membership || req.membership.role !== 'admin') {
    return res.status(403).render('pages/403', { title: 'Forbidden' });
  }
  next();
}
