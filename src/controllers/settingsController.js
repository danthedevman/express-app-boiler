import { getDb } from '../db/mongo.js';
import { getWorkspaceDb } from '../db/tenancy.js';

export const getSettings = async (req, res) => {
  res.render('pages/settings', { title: 'Settings', workspace: req.workspace });
};

export const deleteWorkspace = async (req, res) => {
  const db = getDb();
  const ws = req.workspace;
  if (!ws) return res.redirect('/wizard/workspace');

  const input = (req.body.confirmName || '').trim();
  if (input !== ws.name) {
    req.flash('error', 'Workspace name did not match.');
    return res.redirect(`/w/${ws.publicId}/settings`);
  }

  const me = req.membership;
  if (!me || me.role !== 'admin') {
    return res.status(403).render('pages/403', { title: 'Forbidden' });
  }

  try {
    const wdb = await getWorkspaceDb(ws._id);
    await wdb.dropDatabase();
  } catch (e) { console.error('Drop workspace DB error:', e.message); }

  await db.collection('members').deleteMany({ workspaceId: ws._id });
  await db.collection('workspaces').deleteOne({ _id: ws._id });

  const remaining = await db.collection('members').findOne({ userId: req.user._id, status: 'active' });
  if (remaining) {
    await db.collection('users').updateOne({ _id: req.user._id }, { $unset: { lastWorkspaceId: "" } });
    req.flash('success', 'Workspace deleted. Choose another or create a new one.');
    return res.redirect('/workspaces');
  }

  await db.collection('users').updateOne({ _id: req.user._id }, { $unset: { lastWorkspaceId: "" } });
  req.flash('info', 'Workspace deleted. Create a new workspace to continue.');
  return res.redirect('/wizard/workspace');
};
