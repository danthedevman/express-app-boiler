import { getDb } from '../db/mongo.js';

export async function injectWorkspace(req, res, next) {
  const db = getDb();

  // If the session doesn't yet know a workspace but user is logged in, restore from lastWorkspaceId
  if (req.user && !req.session.currentWorkspaceId) {
    let restored = null;

    if (req.user.lastWorkspaceId) {
      const has = await db.collection('members').findOne({
        userId: req.user._id,
        workspaceId: req.user.lastWorkspaceId,
        status: 'active'
      });
      if (has) restored = req.user.lastWorkspaceId;
    }

    if (!restored) {
      const first = await db.collection('members').findOne({ userId: req.user._id, status: 'active' });
      if (first) {
        restored = first.workspaceId;
        await db.collection('users').updateOne(
          { _id: req.user._id },
          { $set: { lastWorkspaceId: restored } }
        );
      }
    }
    req.session.currentWorkspaceId = restored || null;
  }

  const currentWorkspaceId = req.session.currentWorkspaceId || null;
  res.locals.currentWorkspaceId = currentWorkspaceId;

  let isAdmin = false;
  let currentWorkspaceName = null;
  let workspacesMenu = [];

  try {
    if (req.user) {
      const memberships = await db.collection('members').find({ userId: req.user._id, status: 'active' }).toArray();
      const ids = memberships.map(m => m.workspaceId);
      const workspaces = ids.length ? await db.collection('workspaces').find({ _id: { $in: ids } }).toArray() : [];
      const byId = new Map(workspaces.map(ws => [ws._id, ws]));

      workspacesMenu = memberships.map(m => ({
        id: m.workspaceId,
        name: byId.get(m.workspaceId)?.name || m.workspaceId
      }));

      if (currentWorkspaceId) {
        currentWorkspaceName = byId.get(currentWorkspaceId)?.name || currentWorkspaceId;
        const member = memberships.find(m => m.workspaceId === currentWorkspaceId);
        isAdmin = member?.role === 'admin';
      }
    }
  } catch (e) {
    console.error('injectWorkspace error:', e);
  }

  res.locals.isWorkspaceAdmin = isAdmin;
  res.locals.currentWorkspaceName = currentWorkspaceName;
  res.locals.workspacesMenu = workspacesMenu;
  next();
}
