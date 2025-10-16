// public/js/app.js
document.addEventListener('DOMContentLoaded', () => {
  // ---------------------- Theme (persist) ----------------------
  (function applySavedTheme() {
    try {
      const saved = localStorage.getItem('theme');
      if (saved) document.documentElement.setAttribute('data-bs-theme', saved);
    } catch {}
  })();
  const toggle = document.getElementById('themeToggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      const html = document.documentElement;
      const current = html.getAttribute('data-bs-theme') || 'light';
      const next = current === 'light' ? 'dark' : 'light';
      html.setAttribute('data-bs-theme', next);
      try { localStorage.setItem('theme', next); } catch {}
    });
  }

  // ---------------------- Defensive: demote unintended submits ----------------------
  // Any <button> inside a form with no explicit type but clearly a UI control gets type="button".
  document.querySelectorAll('form button:not([type])').forEach((btn) => {
    const looksLikeNonSubmit =
      btn.hasAttribute('data-bs-toggle') ||
      btn.hasAttribute('data-bs-dismiss') ||
      btn.classList.contains('btn-close') ||
      btn.getAttribute('aria-label') === 'Close';
    if (looksLikeNonSubmit) btn.setAttribute('type', 'button');
  });

  // ---------------------- Copy workspace link ----------------------
  const copyBtn = document.getElementById('copyWsLink');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const wid = copyBtn.getAttribute('data-wid');
      if (!wid) return;
      const base = window.APP_BASE_URL || window.location.origin;
      navigator.clipboard.writeText(`${base}/w/${wid}/`).catch(() => {});
    });
  }

  // ---------------------- CSV email validator (wizard) ----------------------
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
  function validateCsvEmails(textarea, requiredWhenAttr) {
    const raw = (textarea.value || '').split(',');
    const cleaned = raw.map(e => e.trim()).filter(Boolean);
    if (requiredWhenAttr === 'send' && !cleaned.length) {
      textarea.setCustomValidity('Please enter at least one email or click Skip.');
      return false;
    }
    const invalid = cleaned.filter(e => !EMAIL_RE.test(e) || e.includes('..'));
    if (invalid.length) {
      textarea.setCustomValidity('One or more emails are invalid.');
      return false;
    }
    textarea.setCustomValidity('');
    return true;
  }
  document.querySelectorAll('[data-validate="csv-emails"]').forEach((ta) => {
    ta.addEventListener('input', () => ta.setCustomValidity(''));
  });

  // ---------------------- Global confirm modal (hardened) ----------------------
  const confirmModalEl = document.getElementById('confirmModal');
  const confirmMessageEl = document.getElementById('confirmMessage');
  const confirmOkBtn = document.getElementById('confirmOk');
  const confirmCancelBtn = document.getElementById('confirmCancel');

  function showConfirm(message) {
    return new Promise((resolve) => {
      confirmMessageEl.textContent = message || 'Are you sure?';
      const modal = new bootstrap.Modal(confirmModalEl, { backdrop: 'static', keyboard: false });

      let handled = false;

      const setBusy = (busy) => {
        confirmOkBtn.disabled = busy;
        confirmCancelBtn.disabled = busy;
        if (busy) {
          if (!confirmOkBtn.dataset.originalText) {
            confirmOkBtn.dataset.originalText = confirmOkBtn.textContent;
          }
          confirmOkBtn.textContent = 'Please wait…';
        } else if (confirmOkBtn.dataset.originalText) {
          confirmOkBtn.textContent = confirmOkBtn.dataset.originalText;
          delete confirmOkBtn.dataset.originalText;
        }
      };

      const done = (ok) => {
        if (handled) return;
        handled = true;
        setBusy(false);
        try { modal.hide(); } catch {}
        resolve(ok);
      };

      const okHandler = () => { setBusy(true); done(true); };
      const cancelHandler = () => { setBusy(true); done(false); };
      const hiddenHandler = () => { done(false); };

      // wire once
      confirmOkBtn.addEventListener('click', okHandler, { once: true });
      confirmCancelBtn.addEventListener('click', cancelHandler, { once: true });
      confirmModalEl.addEventListener('hidden.bs.modal', hiddenHandler, { once: true });

      // show after wiring
      setBusy(false);
      modal.show();
    });
  }

  // Intercept links with data-confirm
  document.body.addEventListener('click', async (e) => {
    const a = e.target.closest('a[data-confirm]');
    if (!a) return;
    e.preventDefault();
    const ok = await showConfirm(a.getAttribute('data-confirm'));
    if (ok) window.location.href = a.getAttribute('href');
  }, true);

  // ---------------------- Double-submit guard + validation + confirm ----------------------
  const forms = document.querySelectorAll('.needs-validation');

  function disableSubmitButtons(form) {
    const btns = form.querySelectorAll('button[type="submit"], input[type="submit"], .btn[type="submit"]');
    btns.forEach(b => {
      if (!b.dataset.originalText) b.dataset.originalText = b.innerHTML || b.value || '';
      b.disabled = true;
      if (b.tagName === 'BUTTON') b.innerHTML = 'Please wait…';
      else b.value = 'Please wait…';
    });
  }
  function reenableSubmitter(btn) {
    if (!btn) return;
    btn.disabled = false;
    if (btn.tagName === 'BUTTON' && btn.dataset.originalText) btn.innerHTML = btn.dataset.originalText;
    if (btn.tagName !== 'BUTTON' && btn.dataset.originalText) btn.value = btn.dataset.originalText;
  }

  Array.prototype.slice.call(forms).forEach((form) => {
    form.addEventListener('submit', async function (event) {
      // Already in-flight? block duplicates (covers Enter+click)
      if (form.dataset.submitting === 'true') {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      const submitter = event.submitter || form.querySelector('button[type="submit"],input[type="submit"]');

      // CSV conditional requirement
      const csv = form.querySelector('[data-validate="csv-emails"]');
      if (csv) {
        const requiredWhen = csv.getAttribute('data-required-when'); // e.g., 'send'
        const mustRequire = submitter && submitter.getAttribute('data-action') === requiredWhen;
        if (!validateCsvEmails(csv, mustRequire ? 'send' : '')) {
          csv.classList.add('is-invalid');
        } else {
          csv.classList.remove('is-invalid');
        }
      }

      // Built-in validity
      if (!form.checkValidity()) {
        event.preventDefault();
        event.stopPropagation();
        form.classList.add('was-validated');
        reenableSubmitter(submitter);
        return;
      }

      // Confirmation (form-level or button-level)
      const msgFromForm = form.getAttribute('data-confirm');
      const msgFromBtn  = submitter && submitter.getAttribute('data-confirm');
      const message = msgFromBtn || msgFromForm;

      if (message) {
        event.preventDefault();
        event.stopPropagation();
        const ok = await showConfirm(message);
        if (!ok) {
          // user canceled
          reenableSubmitter(submitter);
          return;
        }
        // proceed once: lock + disable + submit programmatically
        form.dataset.submitting = 'true';
        disableSubmitButtons(form);
        // remove data-confirm to avoid loops on programmatic submit
        form.removeAttribute('data-confirm');
        if (submitter) submitter.removeAttribute('data-confirm');
        form.submit();
        return;
      }

      // No confirm: lock + disable and let it submit
      form.dataset.submitting = 'true';
      disableSubmitButtons(form);
      // natural submission continues
    }, false);
  });

  // ---------------------- Enable-on-filled helper ----------------------
  document.querySelectorAll('[data-enable-when-filled]').forEach((btn) => {
    const sel = btn.getAttribute('data-enable-when-filled');
    const field = document.querySelector(sel);
    const update = () => {
      const val = (field && field.value) ? field.value.trim() : '';
      btn.disabled = val.length === 0;
    };
    if (field) {
      field.addEventListener('input', update);
      field.addEventListener('change', update);
      update();
    }
  });
});
