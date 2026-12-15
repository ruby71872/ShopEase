import crypto from 'crypto';

function shouldEnsureCsrfForRequest(req) {
  if (req.session && (req.session.csrfToken || req.session.userId)) {
    return true;
  }
  const p = req.path || '';
  if (
    p === '/api/csrf-token' ||
    p.startsWith('/api/auth') ||
    p.startsWith('/api/admin')
  ) {
    return true;
  }
  return !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
}

export function ensureCsrfToken(req, res, next) {
  if (req.session && !req.session.csrfToken && shouldEnsureCsrfForRequest(req)) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  next();
}

export function verifyCsrf(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  const origin = req.get('origin');
  const rawExpectedHost = req.get('x-forwarded-host') || req.get('host');
  const expectedHost = rawExpectedHost
    ? String(rawExpectedHost).split(',')[0].trim().replace(/:(443|80)$/, '')
    : '';
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host.replace(/:(443|80)$/, '');
      if (originHost !== expectedHost) {
        return res.status(403).json({ error: 'Cross-origin request blocked.' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }

  const sessionToken = req.session && req.session.csrfToken;
  const headerToken = req.get('x-csrf-token');

  if (!sessionToken || !headerToken) {
    return res.status(419).json({
      error: 'Security session expired. Please retry or refresh the page.',
      code: 'CSRF_EXPIRED',
    });
  }

  const a = Buffer.from(sessionToken, 'utf8');
  const b = Buffer.from(headerToken, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(419).json({
      error: 'Security token expired. Please retry or refresh the page.',
      code: 'CSRF_EXPIRED',
    });
  }

  next();
}
