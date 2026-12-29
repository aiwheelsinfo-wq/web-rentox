import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle } from '../api/rentox.js';
import { routes } from '../server/routes.js';
import { endpoints } from '../src/config/api.js';
import { clearPrivateData } from '../src/utils/privateData.js';
import { generateInvoiceHtml } from '../src/utils/generateInvoiceHtml.js';

const env = { RENTOX_SESSION_KEY: 'ab'.repeat(32), RENTOX_CLIENT_KEY: 'test-only' };
const origin = 'https://rentox.example';
const phone = '9000000000';
const call = (op, body, cookie = '', site = origin) =>
  new Request(origin + '/api/rentox?op=' + op, {
    method: body ? 'POST' : 'GET',
    headers: { origin: site, cookie, 'content-type': 'application/json', 'x-rentox-web': '1' },
    body: body && JSON.stringify(body),
  });
const cookieOf = response => response.headers.get('set-cookie').split(';')[0];

async function verify(registered) {
  const response = await handle(call('verifyOtp', { phone, otp: '123456' }), env,
    async () => Response.json({ status: 'success', is_registered: registered,
      ...(registered ? { token: 'test-credential' } : { registration_token: 'test-registration' }) }));
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /token|test-credential|test-registration/);
  assert.match(response.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.doesNotMatch(cookieOf(response), /test-credential|test-registration/);
  return cookieOf(response);
}

test('OTP issues a protected browser cookie and logout expires it', async () => {
  const cookie = await verify(true);
  const res = await handle(call('bookingStatus', null, cookie), env, async (url, init) => {
    assert.equal(url.searchParams.get('phone_number'), phone);
    assert.equal(init.headers.get('authorization'), 'Bearer test-credential');
    return Response.json([]);
  });
  assert.equal(res.status, 200);
  const logout = await handle(call('logout', {}, cookie), env);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
});

test('registration proof is limited to the verified number and exchanged server side', async () => {
  const cookie = await verify(false);
  assert.equal((await handle(call('bookingStatus', null, cookie), env)).status, 401);
  assert.equal((await handle(call('customerReg', { phone_number: '8111111111' }, cookie), env)).status, 403);
  const res = await handle(call('customerReg', { phone_number: phone }, cookie), env,
    async (_, init) => {
      assert.equal(JSON.parse(init.body).reg_token, 'test-registration');
      return Response.json({ status: 'success', token: 'test-issued' });
    });
  assert.equal(res.status, 200);
  assert.notEqual(cookieOf(res), cookie);
  assert.deepEqual(await res.json(), { status: 'success' });
});

test('only same-origin requests and known routes are accepted', async () => {
  assert.equal((await handle(call('sendOtp', { phone }, '', 'https://elsewhere.example'), env)).status, 403);
  assert.equal((await handle(call('unknown'), env)).status, 404);
  assert.equal((await handle(call('getBookingConfig'), {})).status, 503);
  assert.equal((await handle(call('bookingStatus'), env)).status, 401);
  assert.deepEqual(Object.keys(endpoints).sort(), [...Object.keys(routes), 'logout'].sort());
});

test('fare coordinates remain in the POST body', async () => {
  const fare = { fromLat: 11.1, fromLng: 75.2, fromAddress: 'Test' };
  const res = await handle(call('selectCarCostList', fare), env, async (url, init) => {
    assert.equal(url.search, '');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(Buffer.from(init.body)), fare);
    assert.equal(init.headers.get('x-rentox-client-key'), env.RENTOX_CLIENT_KEY);
    return Response.json([]);
  });
  assert.equal(res.status, 200);
});

test('guest invoice requires a matching link and hides the tracking credential', async () => {
  const invoice = async () => Response.json({ tracking_token: 'ticket', id: 1 });
  const op = 'getInvoiceData&bookingId=1';
  assert.equal((await handle(call(op), env, invoice)).status, 401);
  assert.equal((await handle(call(op + '&token=other'), env, invoice)).status, 403);
  assert.deepEqual(await (await handle(call(op + '&token=ticket'), env, invoice)).json(), { id: 1 });
});

test('invoice prints user fields as text without executable markup', () => {
  const html = generateInvoiceHtml({ name: 'A & B', business_name: '<Company>', from_address: '<Station>', trip_type: 'One-way' });
  assert.match(html, /A &amp; B/);
  assert.match(html, /&lt;Company&gt;/);
  assert.match(html, /&lt;Station&gt;/);
  assert.doesNotMatch(html, /<script|onclick=/i);
});

test('clear account, support, GPS and legacy credentials without deleting unrelated keys', () => {
  const storage = { search_fromLat: '1', rentox_cust_phone: phone, rentox_agent_profile: '{}',
    rentox_jwt_token: 'test', cust_phone_number: phone, unrelated: 'keep',
    removeItem(key) { delete this[key]; } };
  clearPrivateData(storage);
  assert.deepEqual(Object.keys(storage), ['unrelated', 'removeItem']);
});

test('Vercel sends anti-framing, transport and content security headers', () => {
  const headers = JSON.parse(readFileSync('vercel.json')).headers[0].headers;
  const values = Object.fromEntries(headers.map(h => [h.key, h.value]));
  assert.match(values['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.equal(values['X-Content-Type-Options'], 'nosniff');
  assert.equal(values['Referrer-Policy'], 'no-referrer');
  assert.ok(values['Strict-Transport-Security']);
});
