import { getDb } from '../db/mongo.js';
import { initializeWorkspace } from '../db/tenancy.js';
import { ObjectId } from 'mongodb';
import { sendMail } from '../utils/mailer.js';
import { generatePublicId } from '../utils/pubid.js';
import crypto from 'crypto';

function tokenPair() {
  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, hash };
}
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isValidEmail = (e) => EMAIL_REGEX.test(e) && !e.includes('..');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const getWorkspaceName = async (req, res) => {
  res.render('wizard/name', { title: 'Create Workspace', layout: 'layouts/wizard', value: '', fieldError: '' });
};

export const postWorkspaceName = async (req, res) => {
  const db = getDb();
  const name = (req.body.name || '').trim();

  if (!name) {
    return res.status(400).render('wizard/name', {
      title: 'Create Workspace', layout: 'layouts/wizard',
      value: '', fieldError: 'Please enter a workspace name.'
    });
  }

  // Duplicate name check is per OWNER only
  const existing = await db.collection('workspaces').findOne({
    ownerId: req.user._id,
    name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' }
  });
  if (existing) {
    return res.status(409).render('wizard/name', {
      title: 'Create Workspace', layout: 'layouts/wizard',
      value: name, fieldError: 'You already have a workspace with that name.'
    });
  }

  // Generate unique publicId
  let publicId = generatePublicId();
  for (let i = 0; i < 5; i++) {
    const dup = await db.collection('workspaces').findOne({ publicId });
    if (!dup) break;
    publicId = generatePublicId();
  }

  const workspaceId = new ObjectId().toString();

  await db.collection('workspaces').insertOne({
    _id: workspaceId,
    publicId,
    name,
    ownerId: req.user._id,
    createdAt: new Date()
  });

  await db.collection('members').insertOne({
    workspaceId,
    userId: req.user._id,
    email: req.user.email,
    role: 'admin',
    status: 'active',
    createdAt: new Date()
  });

  await initializeWorkspace(workspaceId);

  // remember as last workspace
  await db.collection('users').updateOne(
    { _id: req.user._id },
    { $set: { lastWorkspaceId: workspaceId } }
  );

  // ✅ After naming, go to the Invite step (wizard layout, no navbar)
  req.flash('success', 'Workspace created. Invite your team?');
  return res.redirect(`/w/${publicId}/wizard/invite`);
};

export const getInvite = async (req, res) => {
  // resolveWorkspace middleware sets req.workspace and res.locals.currentPublicId
  if (!req.workspace) {
    req.flash('info', 'Please create a workspace first.');
    return res.redirect('/wizard/workspace');
  }
  res.render('wizard/invite', { title: 'Invite Team', layout: 'layouts/wizard' });
};

export const postInvite = async (req, res) => {
  const db = getDb();
  if (!req.workspace) {
    req.flash('info', 'Please create a workspace first.');
    return res.redirect('/wizard/workspace');
  }
  const workspaceId = req.workspace._id;
  const lowerSelf = (req.user?.email || '').toLowerCase();

  const roleToAssign = (req.body.role || 'member').toLowerCase() === 'admin' ? 'admin' : 'member';
  const raw = (req.body.emails || '').split(',');
  const cleaned = raw.map(e => e.trim().toLowerCase()).filter(Boolean);

  const unique = Array.from(new Set(cleaned));
  const invalid = [], existingMembers = [], selfEmails = [], invitedNow = [], duplicates = [], mailFailed = [];
  if (cleaned.length !== unique.length) {
    const dupSet = new Set();
    cleaned.forEach(e => { if (dupSet.has(e)) duplicates.push(e); dupSet.add(e); });
  }

  for (const email of unique) {
    if (!isValidEmail(email)) { invalid.push(email); continue; }
    if (email === lowerSelf) { selfEmails.push(email); continue; }
    const alreadyMember = await db.collection('members').findOne({ workspaceId, email });
    if (alreadyMember) { existingMembers.push(email); continue; }

    let user = await db.collection('users').findOne({ email });
    const { token, hash } = tokenPair();
    const expires = new Date(Date.now() + 1000 * 60 * 60);

    if (!user) {
      const ins = await db.collection('users').insertOne({
        email, createdAt: new Date(), invited: true, resetTokenHash: hash, resetTokenExp: expires
      });
      user = await db.collection('users').findOne({ _id: ins.insertedId });
    } else {
      await db.collection('users').updateOne({ _id: user._id }, { $set: { invited: true, resetTokenHash: hash, resetTokenExp: expires } });
    }

    await db.collection('members').insertOne({
      workspaceId, userId: user._id, email, role: roleToAssign, status: 'active', createdAt: new Date()
    });

    const link = `${process.env.APP_BASE_URL || 'http://localhost:3000'}/reset/${token}`;
    try {
      await sendMail({
        to: email,
        subject: `You’ve been invited to ${req.workspace.name}`,
        text: `Set your password: ${link}`,
        html: `<p>You’ve been invited to <strong>${req.workspace.name}</strong>.</p><p><a href="${link}">Set your password</a> to get started.</p>`
      });
    } catch (e) { console.error('wizard invite mail error:', e.message); mailFailed.push(email); }
    invitedNow.push(email);
  }

  const parts = [];
  if (invitedNow.length) parts.push(`Invited: ${invitedNow.join(' ')}`);
  if (invalid.length) parts.push(`Invalid: ${invalid.join(' ')}`);
  if (existingMembers.length) parts.push(`Already in workspace: ${existingMembers.join(' ')}`);
  if (selfEmails.length) parts.push(`Skipped self: ${selfEmails.join(' ')}`);
  if (duplicates.length) parts.push(`Duplicates ignored: ${Array.from(new Set(duplicates)).join(' ')}`);
  if (mailFailed.length) parts.push(`Mail failed: ${mailFailed.join(' ')}`);
  const msg = parts.join(' | ');
  if (msg) req.flash(invalid.length || mailFailed.length ? 'warning' : 'success', msg);

  // After invite (or skip), land in the workspace
  res.redirect(`/w/${req.workspace.publicId}/`);
};
