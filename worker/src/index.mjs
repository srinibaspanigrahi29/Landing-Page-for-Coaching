const API_PATH = '/api/register';
const MAX_BODY_BYTES = 8 * 1024;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const MAX_TRACKED_IPS = 1000;
const rateLimitBuckets = new Map();

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Origin',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const configuredOrigin = getConfiguredOrigin(env.ALLOWED_ORIGIN);
    const requestOrigin = request.headers.get('Origin');
    const originAllowed = Boolean(
      configuredOrigin && requestOrigin === configuredOrigin
    );
    const corsHeaders = originAllowed
      ? {
          'Access-Control-Allow-Origin': configuredOrigin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        }
      : {};

    if (url.pathname !== API_PATH) {
      return jsonResponse({ success: false, message: 'Not found.' }, 404);
    }

    if (request.method === 'OPTIONS') {
      if (!configuredOrigin) {
        return jsonResponse(
          { success: false, message: 'The registration service is not configured.' },
          503
        );
      }
      if (!originAllowed) {
        return jsonResponse(
          { success: false, message: 'This origin is not allowed.' },
          403
        );
      }
      return new Response(null, { status: 204, headers: responseHeaders(corsHeaders) });
    }

    if (request.method !== 'POST') {
      return jsonResponse(
        { success: false, message: 'Method not allowed.' },
        405,
        { ...corsHeaders, Allow: 'POST, OPTIONS' }
      );
    }

    if (!configuredOrigin) {
      return jsonResponse(
        { success: false, message: 'The registration service is not configured.' },
        503
      );
    }
    if (!originAllowed) {
      return jsonResponse(
        { success: false, message: 'This origin is not allowed.' },
        403
      );
    }
    if (!env.DB) {
      return jsonResponse(
        { success: false, message: 'The registration database is not configured.' },
        503,
        corsHeaders
      );
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (contentType.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return jsonResponse(
        { success: false, message: 'Content-Type must be application/json.' },
        415,
        corsHeaders
      );
    }

    const contentLength = Number(request.headers.get('Content-Length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse(
        { success: false, message: 'The request body is too large.' },
        413,
        corsHeaders
      );
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (isRateLimited(clientIp)) {
      return jsonResponse(
        { success: false, message: 'Too many attempts. Please try again later.' },
        429,
        { ...corsHeaders, 'Retry-After': String(RATE_LIMIT_WINDOW_MS / 1000) }
      );
    }

    let input;
    try {
      input = await readJsonBody(request);
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 400;
      const message =
        error instanceof RequestError
          ? error.message
          : 'Request body must contain valid JSON.';
      return jsonResponse({ success: false, message }, status, corsHeaders);
    }

    let registration;
    try {
      registration = validateRegistration(input);
    } catch (error) {
      return jsonResponse(
        {
          success: false,
          message:
            error instanceof RequestError
              ? error.message
              : 'Please check the submitted information.',
        },
        400,
        corsHeaders
      );
    }

    try {
      const result = await env.DB.prepare(
        `INSERT INTO course_registrations
          (full_name, email, phone, current_profile, learning_goals)
         VALUES (?, ?, ?, ?, ?)`
      )
        .bind(
          registration.full_name,
          registration.email,
          registration.phone,
          registration.current_profile,
          registration.learning_goals
        )
        .run();

      if (!result.success) {
        throw new Error('D1 did not confirm the insert.');
      }
    } catch (error) {
      console.error('Registration insert failed.', error);
      return jsonResponse(
        { success: false, message: 'Could not save your registration. Please try again.' },
        500,
        corsHeaders
      );
    }

    return jsonResponse(
      { success: true, message: 'Registration submitted successfully.' },
      201,
      corsHeaders
    );
  },
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getConfiguredOrigin(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const parsed = new URL(value);
    if (
      !['http:', 'https:'].includes(parsed.protocol) ||
      parsed.origin !== value
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function responseHeaders(extra = {}) {
  return {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    ...extra,
  };
}

function jsonResponse(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: responseHeaders(headers),
  });
}

async function readJsonBody(request) {
  if (!request.body) {
    throw new RequestError(400, 'A JSON request body is required.');
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new RequestError(413, 'The request body is too large.');
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new RequestError(400, 'Request body must contain valid JSON.');
  }
}

function validateRegistration(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new RequestError(400, 'Request body must be a JSON object.');
  }

  const fullName = cleanText(input.full_name, 'Full name', 120, true);
  if (fullName.length < 2) {
    throw new RequestError(400, 'Full name must be at least 2 characters.');
  }

  const email = cleanText(input.email, 'Email', 254, true);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new RequestError(400, 'Please provide a valid email address.');
  }

  const phone = cleanText(input.phone, 'Phone number', 32, true);
  if (!/^\+?[0-9().\s-]+$/.test(phone)) {
    throw new RequestError(400, 'Please provide a valid phone number.');
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    throw new RequestError(400, 'Phone number must contain 7 to 15 digits.');
  }

  const currentProfile = cleanText(
    input.current_profile,
    'Current profile',
    120,
    true
  );
  const learningGoals = cleanText(
    input.learning_goals === undefined ? '' : input.learning_goals,
    'Learning goals',
    2000,
    false
  );

  return {
    full_name: fullName,
    email,
    phone,
    current_profile: currentProfile,
    learning_goals: learningGoals,
  };
}

function cleanText(value, label, maxLength, required) {
  if (typeof value !== 'string') {
    if (!required && value === undefined) return '';
    throw new RequestError(400, `${label} must be text.`);
  }

  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (required && !cleaned) {
    throw new RequestError(400, `${label} is required.`);
  }
  if (cleaned.length > maxLength) {
    throw new RequestError(400, `${label} must be ${maxLength} characters or fewer.`);
  }
  return cleaned;
}

function isRateLimited(ip, now = Date.now()) {
  const bucket = rateLimitBuckets.get(ip);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    if (rateLimitBuckets.size >= MAX_TRACKED_IPS) {
      for (const [key, entry] of rateLimitBuckets) {
        if (now - entry.windowStart >= RATE_LIMIT_WINDOW_MS) {
          rateLimitBuckets.delete(key);
        }
      }
      if (rateLimitBuckets.size >= MAX_TRACKED_IPS) {
        rateLimitBuckets.delete(rateLimitBuckets.keys().next().value);
      }
    }
    rateLimitBuckets.set(ip, { windowStart: now, count: 1 });
    return false;
  }

  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX_REQUESTS;
}
