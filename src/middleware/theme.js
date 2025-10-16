import { getDb } from '../db/mongo.js';

// Priority: user.theme (if logged in) -> cookie 'theme' -> 'light'
// Always sets res.locals.theme no matter what.
export async function setThemeLocals(req, res, next) {
  try {
    let theme = 'light';

    if (req.user) {
      const db = getDb();
      // Only project theme to avoid large doc reads
      const u = await db.collection('users').findOne(
        { _id: req.user._id },
        { projection: { theme: 1 } }
      );
      if (u?.theme === 'dark' || u?.theme === 'light') {
        theme = u.theme;
      }
    } else if (req.cookies?.theme) {
      const t = String(req.cookies.theme);
      if (t === 'dark' || t === 'light') theme = t;
    }

    res.locals.theme = theme; // <- always set
    return next();
  } catch (e) {
    console.error('setThemeLocals error:', e.message);
    res.locals.theme = 'light';
    return next();
  }
}
