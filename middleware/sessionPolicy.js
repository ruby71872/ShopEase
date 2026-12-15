import crypto from 'crypto';

export const SESSION_COOKIE_NAME = 'shopease.auth';
export const LEGACY_SESSION_COOKIE_NAME = 'shopease.sid';

export function isHttpsRequest(req) {
  const xfProto = String(req.get('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || xfProto === 'https');
}

export function applySessionCookiePolicy(req, maxAgeMs) {
  if (!req.session || !req.session.cookie) return;
  const https = isHttpsRequest(req);
  req.session.cookie.httpOnly = true;
  req.session.cookie.path = '/';
  req.session.cookie.sameSite = https ? 'none' : 'lax';
  req.session.cookie.secure = https;
  if (https) {
    req.session.cookie.partitioned = true;
  } else {
    delete req.session.cookie.partitioned;
  }
  if (typeof maxAgeMs === 'number' && maxAgeMs > 0) {
    req.session.cookie.maxAge = maxAgeMs;
  }
}

export function getClearCookieOptions(req) {
  const https = isHttpsRequest(req);
  const opts = {
    httpOnly: true,
    path: '/',
    sameSite: https ? 'none' : 'lax',
    secure: https,
  };
  if (https) {
    opts.partitioned = true;
  }
  return opts;
}

function isValidSignedCookie(rawValue, secret) {
  if (!rawValue || !secret) return false;
  let decoded = rawValue;
  try {
    decoded = decodeURIComponent(rawValue);
  } catch {
    // Use raw if malformed URI sequence
  }
  if (!decoded.startsWith('s:')) return false;
  const dotIdx = decoded.lastIndexOf('.');
  if (dotIdx <= 2) return false;
  const val = decoded.slice(2, dotIdx);
  const mac = decoded.slice(dotIdx + 1);
  const expectedMac = crypto
    .createHmac('sha256', secret)
    .update(val)
    .digest('base64')
    .replace(/=+$/, '');
  const a = Buffer.from(mac, 'utf8');
  const b = Buffer.from(expectedMac, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Prevents browsers that hold both legacy/unpartitioned and partitioned cookies
 * with the same name from shadowing a valid session cookie, and clears legacy
 * `shopease.sid` cookies left over from earlier versions.
 */
export function sanitizeDuplicateSessionCookies(req, res, sessionSecret) {
  const rawHeader = req.headers.cookie;
  if (!rawHeader) return;

  const pairs = rawHeader
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);

  let hasLegacy = false;
  const sessionMatches = [];
  const otherPairs = [];

  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq <= 0) {
      otherPairs.push(pair);
      continue;
    }
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (name === LEGACY_SESSION_COOKIE_NAME) {
      hasLegacy = true;
    } else if (name === SESSION_COOKIE_NAME) {
      sessionMatches.push(val);
    } else {
      otherPairs.push(pair);
    }
  }

  if (hasLegacy) {
    const https = isHttpsRequest(req);
    res.clearCookie(LEGACY_SESSION_COOKIE_NAME, {
      httpOnly: true,
      path: '/',
      sameSite: https ? 'none' : 'lax',
      secure: https,
    });
    if (https) {
      res.clearCookie(LEGACY_SESSION_COOKIE_NAME, {
        httpOnly: true,
        path: '/',
        sameSite: 'none',
        secure: true,
        partitioned: true,
      });
    }
  }

  if (sessionMatches.length > 1) {
    const validMatches = sessionMatches.filter((v) => isValidSignedCookie(v, sessionSecret));
    const chosen = validMatches.length > 0 ? validMatches[validMatches.length - 1] : sessionMatches[sessionMatches.length - 1];
    const rebuilt = [...otherPairs, `${SESSION_COOKIE_NAME}=${chosen}`].join('; ');
    req.headers.cookie = rebuilt;
  }
}
