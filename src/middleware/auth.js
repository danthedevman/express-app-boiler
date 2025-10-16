import { getDb } from '../db/mongo.js';

export function ensureAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return next();
  return res.redirect('/login');
}

// Workspace-scoped admin guard
export async function ensureWorkspaceAdmin(req, res, next) {
  if (!req.isAuthenticated || !req.isAuthenticated()) return res.redirect('/login');

  const currentWs = req.session.currentWorkspaceId || req.user?.workspaceId;
  if (!currentWs) return res.status(403).render('pages/403', { title: 'Forbidden' });

  try {
    const db = getDb();
    const member = await db.collection('members').findOne({
      workspaceId: currentWs,
      userId: req.user._id,
      status: 'active'
    });
    if (member?.role === 'admin') return next();
  } catch (e) {
    console.error('ensureWorkspaceAdmin error:', e);
  }
  return res.status(403).render('pages/403', { title: 'Forbidden' });
}
