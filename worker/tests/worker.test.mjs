import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.mjs';

const allowedOrigin = 'https://nexa.example';

function createDatabase() {
  return {
    inserts: [],
    prepare(query) {
      return {
        bind(...values) {
          return {
            async run() {
              this.database.inserts.push({ query, values });
              return { success: true };
            },
            database: this.database,
          };
        },
        database: this,
      };
    },
  };
}

function createEnv(database = createDatabase()) {
  return { DB: database, ALLOWED_ORIGIN: allowedOrigin };
}

function makeRequest(body, options = {}) {
  return new Request(`https://api.example${options.path || '/api/register'}`, {
    method: options.method || 'POST',
    headers: {
      Origin: options.origin || allowedOrigin,
      'CF-Connecting-IP': options.ip || '192.0.2.1',
      ...(options.headers || {}),
    },
    body: options.method === 'OPTIONS' ? undefined : body,
  });
}

const validRegistration = {
  full_name: 'Rahul Sharma',
  email: 'rahul@gmail.com',
  phone: '+91 98765 43210',
  current_profile: 'Working Professional',
  learning_goals: 'Transition into Product Management.',
};

test('stores a valid registration using bound SQL parameters', async () => {
  const DB = createDatabase();
  const response = await worker.fetch(
    makeRequest(JSON.stringify(validRegistration), {
      headers: { 'Content-Type': 'application/json' },
    }),
    createEnv(DB)
  );

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    success: true,
    message: 'Registration submitted successfully.',
  });
  assert.equal(DB.inserts.length, 1);
  assert.match(DB.inserts[0].query, /VALUES \(\?, \?, \?, \?, \?\)/);
  assert.deepEqual(DB.inserts[0].values, [
    validRegistration.full_name,
    validRegistration.email,
    validRegistration.phone,
    validRegistration.current_profile,
    validRegistration.learning_goals,
  ]);
});

test('rejects missing required fields without inserting', async () => {
  const DB = createDatabase();
  const response = await worker.fetch(
    makeRequest(JSON.stringify({ ...validRegistration, current_profile: '' }), {
      headers: { 'Content-Type': 'application/json' },
    }),
    createEnv(DB)
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /Current profile is required/);
  assert.equal(DB.inserts.length, 0);
});

test('rejects invalid email and phone values', async (t) => {
  for (const [label, change, message] of [
    ['email', { email: 'not-an-email' }, /valid email/],
    ['phone', { phone: '123-abc' }, /valid phone/],
  ]) {
    await t.test(label, async () => {
      const response = await worker.fetch(
        makeRequest(JSON.stringify({ ...validRegistration, ...change }), {
          headers: { 'Content-Type': 'application/json' },
        }),
        createEnv()
      );

      assert.equal(response.status, 400);
      assert.match((await response.json()).message, message);
    });
  }
});

test('enforces exact-origin CORS and handles allowed preflight', async () => {
  const preflight = await worker.fetch(
    makeRequest(undefined, { method: 'OPTIONS' }),
    createEnv()
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), allowedOrigin);

  const denied = await worker.fetch(
    makeRequest(JSON.stringify(validRegistration), {
      origin: 'https://attacker.example',
      headers: { 'Content-Type': 'application/json' },
    }),
    createEnv()
  );
  assert.equal(denied.status, 403);
});

test('reports database failures without returning a success response', async () => {
  const DB = {
    prepare() {
      return {
        bind() {
          return {
            async run() {
              return { success: false };
            },
          };
        },
      };
    },
  };
  const response = await worker.fetch(
    makeRequest(JSON.stringify(validRegistration), {
      headers: { 'Content-Type': 'application/json' },
    }),
    createEnv(DB)
  );

  assert.equal(response.status, 500);
  assert.equal((await response.json()).success, false);
});

test('rejects oversized payloads and rate-limits repeated submissions', async () => {
  const oversized = await worker.fetch(
    makeRequest(JSON.stringify({ ...validRegistration, learning_goals: 'x'.repeat(9000) }), {
      headers: { 'Content-Type': 'application/json' },
    }),
    createEnv()
  );
  assert.equal(oversized.status, 413);

  let finalResponse;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    finalResponse = await worker.fetch(
      makeRequest(JSON.stringify(validRegistration), {
        ip: '192.0.2.10',
        headers: { 'Content-Type': 'application/json' },
      }),
      createEnv()
    );
  }
  assert.equal(finalResponse.status, 429);
});

test('does not expose registration reads or unknown routes', async () => {
  const getResponse = await worker.fetch(
    makeRequest(undefined, { method: 'GET' }),
    createEnv()
  );
  assert.equal(getResponse.status, 405);

  const unknownRoute = await worker.fetch(
    makeRequest('{}', { path: '/api/registrations' }),
    createEnv()
  );
  assert.equal(unknownRoute.status, 404);
});
