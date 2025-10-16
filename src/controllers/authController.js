import bcrypt from 'bcrypt';
import passport from 'passport';
import { getDb } from '../db/mongo.js';
import { ObjectId } from 'mongodb';
import crypto from 'crypto';
import { sendMail } from '../utils/mailer.js';

const SALT_ROUNDS = 10;

// Helpers
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function makeResetPair() {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, hash: hashToken(token) };
}
function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}
function isStrongPassword(pw) {
  // Simple baseline: length >= 8 (customize if you want complexity)
  return typeof pw === 'string' && pw.length >= 8;
}

// Views
export const showLogin = (req, res) =>
  res.render('pages/login', { title: 'Login', layout: 'layouts/auth' });

export const showRegister = (req, res) =>
  res.render('pages/register', { title: 'Register', layout: 'layouts/auth' });

export const showForgot = (req, res) =>
  res.render('pages/forgot', { title: 'Forgot Password', layout: 'layouts/auth' });

export const showReset = async (req, res, next) => {
  try {
    const db = getDb();
    const token = req.params.token || '';
    const hash = hashToken(token);

    const user = await db.collection('users').findOne({
      resetTokenHash: hash,
      resetTokenExp: { $gt: new Date() }
    });

    if (!user) {
      req.flash('error', 'Reset link is invalid or expired.');
      return res.redirect('/forgot');
    }

    res.render('pages/reset', { title: 'Reset Password', layout: 'layouts/auth', token });
  } catch (e) { next(e); }
};

// POST /login
export const loginLocal = (req, res, next) => {
  passport.authenticate('local', async (err, user, info) => {
    try {
      if (err) return next(err);
      if (!user) {
        return res
          .status(401)
          .render('pages/login', {
            title: 'Login',
            layout: 'layouts/auth',
            error: info?.message || 'Invalid email or password.'
          });
      }

      req.logIn(user, async (err2) => {
        if (err2) return next(err2);

        // If we were trying to hit a deep link (/w/:wid/...), go back there
        const back = req.session.returnTo;
        if (back) { delete req.session.returnTo; return res.redirect(back); }

        const db = getDb();

        // Prefer lastWorkspaceId if still valid
        if (user.lastWorkspaceId) {
          const ws = await db.collection('workspaces').findOne({ _id: user.lastWorkspaceId });
          if (ws?.publicId) return res.redirect(`/w/${ws.publicId}/`);
        }

        // Otherwise first active membership
        const first = await db.collection('members')
          .findOne({ userId: user._id, status: 'active' });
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

        // No workspaces → create one via wizard
        req.flash('info', 'Welcome! Create your first workspace.');
        return res.redirect('/wizard/workspace');
      });
    } catch (e) { next(e); }
  })(req, res, next);
};

// POST /register
export const registerUser = async (req, res, next) => {
  try {
    const db = getDb();
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || '');
    const confirm = String(req.body.confirmPassword || '');

    // Basic validation
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.includes('..')) {
      return res
        .status(400)
        .render('pages/register', {
          title: 'Register',
          layout: 'layouts/auth',
          error: 'Please enter a valid email address.'
        });
    }
    if (!isStrongPassword(password)) {
      return res
        .status(400)
        .render('pages/register', {
          title: 'Register',
          layout: 'layouts/auth',
          error: 'Password must be at least 8 characters.'
        });
    }

    if (password !== confirm) {
      return res
        .status(400)
        .render('pages/register', {
          title: 'Register',
          layout: 'layouts/auth',
          error: 'Passwords do not match.'
        });
    }

    // Uniqueness
    const exists = await db.collection('users').findOne({ email });
    if (exists) {
      return res
        .status(409)
        .render('pages/register', {
          title: 'Register',
          layout: 'layouts/auth',
          error: 'An account with that email already exists.'
        });
    }

    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    const now = new Date();

    const { insertedId } = await db.collection('users').insertOne({
      email,
      passwordHash: hash,
      createdAt: now,
      invited: false,
      // resetTokenHash / resetTokenExp absent by default
    });

    // Log them in and send to the workspace wizard
    const user = await db.collection('users').findOne({ _id: insertedId });
    req.login(user, (err) => {
      if (err) return next(err);
      req.flash('success', 'Welcome! Let’s name your workspace.');
      return res.redirect('/wizard/workspace');
    });
  } catch (e) { next(e); }
};

// POST /forgot
export const sendReset = async (req, res, next) => {
  try {
    const db = getDb();
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res
        .status(400)
        .render('pages/forgot', {
          title: 'Forgot Password',
          layout: 'layouts/auth',
          error: 'Please enter your email.'
        });
    }

    const user = await db.collection('users').findOne({ email });
    // For privacy, always act like it "worked"
    if (!user) {
      req.flash('info', 'If that email exists, we sent a reset link.');
      return res.redirect('/login');
    }

    const { token, hash } = makeResetPair();
    const exp = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

    await db.collection('users').updateOne(
      { _id: user._id },
      { $set: { resetTokenHash: hash, resetTokenExp: exp } }
    );

    const base = process.env.APP_BASE_URL || 'http://localhost:3000';
    const url = `${base}/reset/${token}`;

    // Send email
    await sendMail({
      to: email,
      subject: 'Reset your password',
      text: `Reset your password: ${url}`,
      html: `<p>Click to reset your password:</p><p><a href="${url}">${url}</a></p><p>This link expires in 30 minutes.</p>`
    });

    req.flash('success', 'If that email exists, we sent a reset link.');
    res.redirect('/login');
  } catch (e) { next(e); }
};

// POST /reset/:token
export const postReset = async (req, res, next) => {
  try {
    const db = getDb();
    const token = String(req.params.token || '');
    const password = String(req.body.password || '');
    const confirm = String(req.body.confirmPassword || '');
    const hash = hashToken(token);

    const user = await db.collection('users').findOne({
      resetTokenHash: hash,
      resetTokenExp: { $gt: new Date() }
    });

    if (!user) {
      req.flash('error', 'Reset link is invalid or expired.');
      return res.redirect('/forgot');
    }

    if (!isStrongPassword(password)) {
      return res
        .status(400)
        .render('pages/reset', {
          title: 'Reset Password',
          layout: 'layouts/auth',
          token,
          error: 'Password must be at least 8 characters.'
        });
    }
    if (password !== confirm) {
      return res
        .status(400)
        .render('pages/reset', {
          title: 'Reset Password',
          layout: 'layouts/auth',
          token,
          error: 'Passwords do not match.'
        });
    }

    const newHash = await bcrypt.hash(password, SALT_ROUNDS);

    await db.collection('users').updateOne(
      { _id: user._id },
      {
        $set: { passwordHash: newHash, invited: false },
        $unset: { resetTokenHash: '', resetTokenExp: '' }
      }
    );

    // Auto-login after reset for a nice UX
    const fresh = await db.collection('users').findOne({ _id: user._id });
    req.login(fresh, async (err) => {
      if (err) return next(err);

      // Route to last/first workspace if any; else wizard
      // Prefer lastWorkspaceId
      if (fresh.lastWorkspaceId) {
        const ws = await db.collection('workspaces').findOne({ _id: fresh.lastWorkspaceId });
        if (ws?.publicId) return res.redirect(`/w/${ws.publicId}/`);
      }
      const first = await db.collection('members')
        .findOne({ userId: fresh._id, status: 'active' });
      if (first) {
        const ws = await db.collection('workspaces').findOne({ _id: first.workspaceId });
        if (ws?.publicId) {
          await db.collection('users').updateOne(
            { _id: fresh._id },
            { $set: { lastWorkspaceId: ws._id } }
          );
          return res.redirect(`/w/${ws.publicId}/`);
        }
      }

      req.flash('success', 'Password updated. Create your first workspace.');
      res.redirect('/wizard/workspace');
    });
  } catch (e) { next(e); }
};

// GET /logout
export const logout = (req, res) => {
  // Passport v0.6 requires a callback
  req.logout(() => {
    res.redirect('/login');
  });
};
