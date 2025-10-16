import { getDb } from '../db/mongo.js';
import { isValidPublicId } from '../utils/pubid.js';

export async function resolveWorkspace(req, res, next) {
  try {
    const wid = req.params.wid;
    if (!isValidPublicId(wid)) return res.status(404).render('pages/404', { title: 'Not Found' });

    const db = getDb();
    const ws = await db.collection('workspaces').findOne({ publicId: wid });
    if (!ws) return res.status(404).render('pages/404', { title: 'Not Found' });

    if (!req.user) {
      req.session.returnTo = req.originalUrl;
      return res.redirect('/login');
    }

    const membership = await db.collection('members').findOne({
      workspaceId: ws._id,
      userId: req.user._id,
      status: 'active'
    });
    if (!membership) return res.status(404).render('pages/404', { title: 'Not Found' });

    req.workspace = ws;
    req.membership = membership;

    // locals for views
    res.locals.currentWorkspaceId = ws._id;
    res.locals.currentPublicId = ws.publicId;
    res.locals.currentWorkspaceName = ws.name;
    res.locals.isWorkspaceAdmin = membership.role === 'admin';

    next();
  } catch (e) { next(e); }
}
