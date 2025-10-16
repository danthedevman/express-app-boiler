// src/middleware/flash.js
export function flashInit(req, res, next) {
  if (!req.session) {            // safety: session must exist
    req.flash = () => {};
    if (!Array.isArray(res.locals.flash)) res.locals.flash = [];
    return next();
  }
  if (!Array.isArray(req.session._flash)) req.session._flash = [];
  req.flash = (type, message) => {
    if (!type || !message) return;
    if (!Array.isArray(req.session._flash)) req.session._flash = [];
    req.session._flash.push({ type, message });
  };
  if (!Array.isArray(res.locals.flash)) res.locals.flash = [];
  next();
}

export function flashExpose(req, res, next) {
  if (req.session && Array.isArray(req.session._flash) && req.session._flash.length) {
    const out = req.session._flash.slice();
    req.session._flash = [];
    res.locals.flash = Array.isArray(res.locals.flash) ? res.locals.flash.concat(out) : out;
  } else {
    if (!Array.isArray(res.locals.flash)) res.locals.flash = [];
  }
  next();
}
