import { Router } from 'express';

import {
  showLogin, loginLocal, showRegister, registerUser,
  showForgot, sendReset, showReset, postReset, logout
} from '../controllers/authController.js';

import {
  getWorkspaceName, postWorkspaceName, getInvite, postInvite
} from '../controllers/wizardController.js';

import { listWorkspaces, workspaceHome } from '../controllers/workspaceController.js';
import { getSettings, deleteWorkspace } from '../controllers/settingsController.js';

import { resolveWorkspace } from '../middleware/resolveWorkspace.js';
import { ensureWorkspaceAdmin } from '../middleware/authz.js';
import { ensureAuth } from '../middleware/ensureAuth.js'; // you already had this separated
import { redirectIfAuthenticated } from '../middleware/redirectIfAuthenticated.js'; // NEW
import { showProfile } from '../controllers/profileController.js'; // NEW

const root = Router();

// Public auth pages, but redirect if already logged in
root.get('/', (req, res) => res.redirect('/workspaces'));
root.get('/login', redirectIfAuthenticated(), showLogin);
root.post('/login', loginLocal);
root.get('/register', redirectIfAuthenticated(), showRegister);
root.post('/register', registerUser);
root.get('/forgot', redirectIfAuthenticated(), showForgot);
root.post('/forgot', sendReset);
root.get('/reset/:token', redirectIfAuthenticated(), showReset);
root.post('/reset/:token', postReset);
root.get('/logout', logout);

// 🔒 Protected (must be logged in)
root.get('/workspaces', ensureAuth, listWorkspaces);
root.get('/wizard/workspace', ensureAuth, getWorkspaceName);
root.post('/wizard/workspace', ensureAuth, postWorkspaceName);

// NEW: Profile page (was 404 before)
root.get('/profile', ensureAuth, showProfile);

// Workspace-scoped: /w/:wid/...
const ws = Router({ mergeParams: true });

ws.get('/', ensureAuth, resolveWorkspace, workspaceHome);
ws.get('/wizard/invite', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, getInvite);
ws.post('/wizard/invite', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, postInvite);

// Users (admin)
import {
  listUsers, inviteUser, setRole, activateUser, deactivateUser, deleteUser
} from '../controllers/usersController.js';

ws.get('/users', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, listUsers);
ws.post('/users/invite', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, inviteUser);
ws.post('/users/:memberId/role', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, setRole);
ws.post('/users/:memberId/activate', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, activateUser);
ws.post('/users/:memberId/deactivate', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, deactivateUser);
ws.post('/users/:memberId/delete', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, deleteUser);

// Settings
ws.get('/settings', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, getSettings);
ws.post('/settings/delete', ensureAuth, resolveWorkspace, ensureWorkspaceAdmin, deleteWorkspace);

const router = Router();
router.use('/', root);
router.use('/w/:wid', ws);

export default router;
