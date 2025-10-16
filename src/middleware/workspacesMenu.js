// src/middleware/workspacesMenu.js
import { getDb } from '../db/mongo.js';

/**
 * Populates res.locals.workspacesMenu for the navbar dropdown.
 * Works on every request after passport.session(), if a user is logged in.
 */
export async function workspacesMenu(req, res, next) {
  try {
    // Ensure predictable shape
    res.locals.workspacesMenu = Array.isArray(res.locals.workspacesMenu)
      ? res.locals.workspacesMenu
      : [];

    if (!req.user) return next();

    const db = getDb();

    // Find active memberships for this user
    const memberships = await db.collection('members')
      .find({ userId: req.user._id, status: 'active' })
      .project({ workspaceId: 1 })
      .toArray();

    if (!memberships.length) {
      res.locals.workspacesMenu = [];
      return next();
    }

    const wsIds = memberships.map(m => m.workspaceId);
    const workspaces = await db.collection('workspaces')
      .find({ _id: { $in: wsIds } })
      .project({ _id: 1, name: 1, publicId: 1 })
      .toArray();

    // Sort by name for a nicer menu
    workspaces.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    res.locals.workspacesMenu = workspaces.map(w => ({
      id: w._id,             // internal id (string in your app)
      publicId: w.publicId,  // used in URLs: /w/:wid
      name: w.name
    }));

    return next();
  } catch (err) {
    // Don't break the request if menu fails; just continue
    console.error('workspacesMenu middleware error:', err);
    res.locals.workspacesMenu = [];
    return next();
  }
}
