import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import passport from 'passport';
import cookieParser from 'cookie-parser';
import expressLayouts from 'express-ejs-layouts';
import csurf from 'csurf';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

import routes from './routes/index.js';
import './config/passport.js';
import { connectToDb } from './db/mongo.js';
import { flashInit, flashExpose } from './middleware/flash.js';
import { setThemeLocals } from './middleware/theme.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

await connectToDb();

/* Views & static */
app.set('views', path.join(__dirname, '..', 'views'));
app.set('view engine', 'ejs');
app.use(expressLayouts);
app.set('layout', 'layouts/main');
app.use(express.static(path.join(__dirname, '..', 'public')));

/* Parsers */
app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());

/* Security headers */
app.disable('x-powered-by');

/* Per-request CSP nonce (for the tiny inline theme boot only) */
app.use((req, res, next) => {
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
});

/* Helmet + CSP: allow jsDelivr; keep everything else tight */
app.use(helmet({ crossOriginEmbedderPolicy: false }));
app.use(helmet.contentSecurityPolicy({
  useDefaults: true,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: [
      "'self'",
      "https://cdn.jsdelivr.net",
      // allow our single tiny inline script that sets the theme before paint
      (req, res) => `'nonce-${res.locals.cspNonce}'`
    ],
    styleSrc: [
      "'self'",
      "https://cdn.jsdelivr.net",
      // If you have any style="" attributes or Bootstrap uses inline styles, keep this:
      "'unsafe-inline'"
    ],
    imgSrc: ["'self'", "data:"],
    fontSrc: ["'self'", "https://cdn.jsdelivr.net", "data:"],
    connectSrc: ["'self'", "https://cdn.jsdelivr.net"], // sourcemaps / fetch to CDN
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'self'"],
    upgradeInsecureRequests: []
  }
}));

/* Session */
const sessionOptions = {
  name: '__host.sid',
  secret: process.env.SESSION_SECRET || 'change_me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24
  }
};
if (process.env.MONGO_URI) {
  sessionOptions.store = MongoStore.create({
    mongoUrl: process.env.MONGO_URI,
    ttl: 14 * 24 * 60 * 60
  });
}
app.use(session(sessionOptions));

/* Safe default locals */
app.use((req, res, next) => {
  res.locals.theme ??= 'light';
  res.locals.user ??= null;
  res.locals.currentWorkspaceId ??= null;
  res.locals.currentWorkspaceName ??= null;
  res.locals.currentPublicId ??= null;
  res.locals.workspacesMenu ??= [];
  res.locals.isWorkspaceAdmin ??= false;
  res.locals.flash ??= [];
  res.locals.APP_BASE_URL = process.env.APP_BASE_URL || '';
  next();
});

/* Flash */
app.use(flashInit);

/* Passport */
import { workspacesMenu } from './middleware/workspacesMenu.js';

// ...

app.use(passport.initialize());
app.use(passport.session());

// Make user visible to views
app.use((req, res, next) => { res.locals.user = req.user || null; next(); });

// ⬇️ NEW: populate the navbar workspaces list for logged-in users
app.use(workspacesMenu);

/* CSRF */
const csrfProtection = csurf({ cookie: false });
app.use(csrfProtection);
app.use((req, res, next) => { res.locals.csrfToken = req.csrfToken(); next(); });

/* Theme + flash -> locals */
app.use(setThemeLocals);
app.use(flashExpose);

/* Rate limit workspace-scoped routes */
const widLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/w/:wid', widLimiter);

/* Routes */
app.use('/', routes);

/* 404 */
app.use((req, res) => res.status(404).render('pages/404', { title: 'Not Found' }));

/* Error handler */
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || 500;
  res.status(status).render('pages/500', {
    title: 'Server Error',
    error: process.env.NODE_ENV === 'production' ? null : err.message
  });
});

export default app;
