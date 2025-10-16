import { getDb } from '../db/mongo.js';

// Paths that should NOT be redirected (auth, wizard, assets, etc.)
const ALLOWLIST = [
  '/login', '/register', '/logout',
  '/forgot', '/reset/',
  '/wizard/workspace', '/wizard/invite'
];

function isAllowed(path) {
  return ALLOWLIST.some(p => path.startsWith(p)) || path.startsWith('/public/') || path.startsWith('/css/') || path.startsWith('/js/');
}

export async function ensureOnboarded(req, res, next) {
  // Only care about authenticated users
  if (!req.user) return next();
  if (isAllowed(req.path)) return next();

  try {
    const db = getDb();
    const membershipCount = await db.collection('members').countDocuments({ userId: req.user._id, status: 'active' });

    if (membershipCount === 0) {
      // Figure out where they left off
      // If they have NOT created any workspace doc, send to name step
      // (workspace doc only exists after POST /wizard/workspace)
      // NOTE: we key by any membership, so if count is 0, they don't own or belong yet.
      return res.redirect('/wizard/workspace');
    }
  } catch (e) {
    console.error('ensureOnboarded error:', e);
  }
  return next();
}
