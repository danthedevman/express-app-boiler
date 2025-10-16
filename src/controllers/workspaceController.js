import { getDb } from '../db/mongo.js';

export const workspaceHome = async (req, res) => {
  res.render('pages/home', { title: req.workspace?.name || 'Home' });
};

export const listWorkspaces = async (req, res) => {
  const db = getDb();
  const memberships = await db.collection('members').find({ userId: req.user?._id, status: 'active' }).toArray();
  const ids = memberships.map(m => m.workspaceId);
  const workspaces = ids.length ? await db.collection('workspaces').find({ _id: { $in: ids } }).toArray() : [];
  const byId = new Map(workspaces.map(ws => [ws._id, ws]));
  const enriched = memberships.map(m => ({
    ...m,
    name: byId.get(m.workspaceId)?.name || m.workspaceId,
    publicId: byId.get(m.workspaceId)?.publicId
  }));
  res.render('pages/workspaces', { title: 'Workspaces', memberships: enriched });
};
