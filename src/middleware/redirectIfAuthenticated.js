// Redirect authenticated users away from public auth pages.
// Sends them to their last or first workspace, or the wizard if none.
import { getDb } from '../db/mongo.js';

export function redirectIfAuthenticated() {
  return async (req, res, next) => {
    try {
      if (!(req.isAuthenticated && req.isAuthenticated())) return next();

      const db = getDb();
      const user = req.user;

      if (user.lastWorkspaceId) {
        const ws = await db.collection('workspaces').findOne({ _id: user.lastWorkspaceId });
        if (ws?.publicId) return res.redirect(`/w/${ws.publicId}/`);
      }

      const first = await db.collection('members').findOne({ userId: user._id, status: 'active' });
      if (first) {
        const ws = await db.collection('workspaces').findOne({ _id: first.workspaceId });
        if (ws?.publicId) {
          await db.collection('users').updateOne(
            { _id: user._id },
            { $set: { lastWorkspaceId: ws._id } }
          );
          return res.redirect(`/w/${ws.publicId}/`);
        }
      }

      return res.redirect('/wizard/workspace');
    } catch (e) {
      return next(e);
    }
  };
}
