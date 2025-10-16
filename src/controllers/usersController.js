import { getDb } from '../db/mongo.js';
import { ObjectId } from 'mongodb';
import { sendMail } from '../utils/mailer.js';
import crypto from 'crypto';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isValidEmail = (e) => EMAIL_REGEX.test(e) && !e.includes('..');

function tokenPair() {
  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, hash };
}

/** GET /w/:wid/users */
export const listUsers = async (req, res, next) => {
  try {
    const db = getDb();
    const workspaceId = req.workspace._id;
    const members = await db.collection('members')
      .find({ workspaceId })
      .sort({ createdAt: -1 })
      .toArray();

    res.render('pages/users', {
      title: `${req.workspace.name} · Users`,
      members
    });
  } catch (e) { next(e); }
};

/** POST /w/:wid/users/invite */
export const inviteUser = async (req, res, next) => {
  try {
    const db = getDb();
    const workspaceId = req.workspace._id;
    const lowerSelf = (req.user?.email || '').toLowerCase();
    const roleInput = (req.body.role || 'member').toLowerCase() === 'admin' ? 'admin' : 'member';

    const source = (req.body.email || req.body.emails || '').trim();
    const emails = source.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

    if (!emails.length) {
      req.flash('error', 'Please enter at least one valid email.');
      return res.redirect(`/w/${req.workspace.publicId}/users`);
    }

    const unique = Array.from(new Set(emails));
    const invalid = [], existingMembers = [], selfEmails = [], invitedNow = [], duplicates = [], mailFailed = [];

    if (emails.length !== unique.length) {
      const seen = new Set(); emails.forEach(e => { if (seen.has(e)) duplicates.push(e); seen.add(e); });
    }

    for (const email of unique) {
      if (!isValidEmail(email)) { invalid.push(email); continue; }
      if (email === lowerSelf) { selfEmails.push(email); continue; }

      const alreadyMember = await db.collection('members').findOne({ workspaceId, email });
      if (alreadyMember) { existingMembers.push(email); continue; }

      let user = await db.collection('users').findOne({ email });
      const { token, hash } = tokenPair();
      const expires = new Date(Date.now() + 1000 * 60 * 60); // 1h

      if (!user) {
        const ins = await db.collection('users').insertOne({
          email, createdAt: new Date(), invited: true,
          resetTokenHash: hash, resetTokenExp: expires
        });
        user = await db.collection('users').findOne({ _id: ins.insertedId });
      } else {
        await db.collection('users').updateOne(
          { _id: user._id },
          { $set: { invited: true, resetTokenHash: hash, resetTokenExp: expires } }
        );
      }

      await db.collection('members').insertOne({
        workspaceId, userId: user._id, email, role: roleInput, status: 'active', createdAt: new Date()
      });

      const link = `${process.env.APP_BASE_URL || 'http://localhost:3000'}/reset/${token}`;
      try {
        await sendMail({
          to: email,
          subject: `You’ve been invited to ${req.workspace.name}`,
          text: `Set your password: ${link}`,
          html: `<p>You’ve been invited to <strong>${req.workspace.name}</strong>.</p><p><a href="${link}">Set your password</a> to get started.</p>`
        });
      } catch (e) { console.error('invite mail error:', e.message); mailFailed.push(email); }
      invitedNow.push(email);
    }

    const parts = [];
    if (invitedNow.length) parts.push(`Invited: ${invitedNow.join(' ')}`);
    if (invalid.length) parts.push(`Invalid: ${invalid.join(' ')}`);
    if (existingMembers.length) parts.push(`Already in workspace: ${existingMembers.join(' ')}`);
    if (selfEmails.length) parts.push(`Skipped self: ${selfEmails.join(' ')}`);
    if (duplicates.length) parts.push(`Duplicates ignored: ${Array.from(new Set(duplicates)).join(' ')}`);
    if (mailFailed.length) parts.push(`Mail failed: ${mailFailed.join(' ')}`);
    const msg = parts.join(' | ') || 'Done';
    const type = invalid.length || mailFailed.length ? 'warning' : 'success';
    req.flash(type, msg);
    res.redirect(`/w/${req.workspace.publicId}/users`);
  } catch (e) { next(e); }
};

/** POST /w/:wid/users/:memberId/role */
export const setRole = async (req, res, next) => {
  try {
    const db = getDb();
    const workspaceId = req.workspace._id;
    const memberId = req.params.memberId;
    const newRole = (req.body.role || 'member').toLowerCase() === 'admin' ? 'admin' : 'member';

    const member = await db.collection('members').findOne({ _id: new ObjectId(memberId), workspaceId });
    if (!member) { req.flash('error', 'Member not found.'); return res.redirect(`/w/${req.workspace.publicId}/users`); }

    if (member.role === 'admin' && newRole !== 'admin') {
      const adminCount = await db.collection('members').countDocuments({ workspaceId, role: 'admin', status: 'active' });
      if (adminCount <= 1) {
        req.flash('error', 'Cannot demote the last admin.');
        return res.redirect(`/w/${req.workspace.publicId}/users`);
      }
    }

    await db.collection('members').updateOne({ _id: member._id }, { $set: { role: newRole } });
    req.flash('success', 'Role updated.');
    res.redirect(`/w/${req.workspace.publicId}/users`);
  } catch (e) { next(e); }
};

/** POST /w/:wid/users/:memberId/deactivate */
export const deactivateUser = async (req, res, next) => {
  try {
    const db = getDb();
    const workspaceId = req.workspace._id;
    const member = await db.collection('members').findOne({ _id: new ObjectId(req.params.memberId), workspaceId });
    if (!member) { req.flash('error', 'Member not found.'); return res.redirect(`/w/${req.workspace.publicId}/users`); }

    if (member.role === 'admin') {
      const count = await db.collection('members').countDocuments({ workspaceId, role: 'admin', status: 'active' });
      if (count <= 1) { req.flash('error', 'Cannot deactivate the last admin.'); return res.redirect(`/w/${req.workspace.publicId}/users`); }
    }

    await db.collection('members').updateOne({ _id: member._id }, { $set: { status: 'deactivated' } });
    req.flash('success', 'User deactivated.');
    res.redirect(`/w/${req.workspace.publicId}/users`);
  } catch (e) { next(e); }
};

/** POST /w/:wid/users/:memberId/activate */
export const activateUser = async (req, res, next) => {
  try {
    const db = getDb();
    const workspaceId = req.workspace._id;
    const member = await db.collection('members').findOne({ _id: new ObjectId(req.params.memberId), workspaceId });
    if (!member) { req.flash('error', 'Member not found.'); return res.redirect(`/w/${req.workspace.publicId}/users`); }

    await db.collection('members').updateOne({ _id: member._id }, { $set: { status: 'active' } });
    req.flash('success', 'User activated.');
    res.redirect(`/w/${req.workspace.publicId}/users`);
  } catch (e) { next(e); }
};

/** POST /w/:wid/users/:memberId/delete */
export const deleteUser = async (req, res, next) => {
  try {
    const db = getDb();
    const workspaceId = req.workspace._id;
    const member = await db.collection('members').findOne({ _id: new ObjectId(req.params.memberId), workspaceId });
    if (!member) { req.flash('error', 'Member not found.'); return res.redirect(`/w/${req.workspace.publicId}/users`); }

    if (member.role === 'admin') {
      const count = await db.collection('members').countDocuments({ workspaceId, role: 'admin', status: 'active' });
      if (count <= 1) { req.flash('error', 'Cannot remove the last admin.'); return res.redirect(`/w/${req.workspace.publicId}/users`); }
    }

    await db.collection('members').deleteOne({ _id: member._id });
    req.flash('success', 'User removed from workspace.');
    res.redirect(`/w/${req.workspace.publicId}/users`);
  } catch (e) { next(e); }
};
