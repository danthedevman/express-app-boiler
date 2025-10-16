import passport from 'passport';
import { Strategy as LocalStrategy } from 'passport-local';
import bcrypt from 'bcrypt';
import { getDb } from '../db/mongo.js';
import { ObjectId } from 'mongodb';

async function loadUserProfileById(id) {
  const db = getDb();
  return db.collection('users').findOne({ _id: new ObjectId(id) });
}

passport.serializeUser((user, done) => {
  done(null, { id: user._id?.toString?.() });
});

passport.deserializeUser(async (sessionUser, done) => {
  try {
    const user = await loadUserProfileById(sessionUser.id);
    done(null, user);
  } catch (e) {
    done(e);
  }
});

passport.use(new LocalStrategy(
  { usernameField: 'email', passwordField: 'password' },
  async (email, password, done) => {
    try {
      const db = getDb();
      const user = await db.collection('users').findOne({ email: email.toLowerCase() });
      if (!user || !user.passwordHash) return done(null, false, { message: 'Invalid credentials' });
      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) return done(null, false, { message: 'Invalid credentials' });
      return done(null, user);
    } catch (err) {
      done(err);
    }
  }
));
