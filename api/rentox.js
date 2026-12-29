import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { routes } from '../server/routes.js';

const cookie = '__Host-rentox';
const reads = new Set(['getPaymentConfig', 'getInvoiceData', 'bookingStatus', 'driverDetails',
  'getCityBoundaries', 'getBookingConfig', 'getServiceStatus', 'getTripReview', 'getTripIncidents']);
const publicOps = new Set(['sendOtp', 'verifyOtp', 'selectCarCostList', 'getCityBoundaries',
  'getBookingConfig', 'getServiceStatus', 'getPaymentConfig', 'getInvoiceData', 'support']);

function seal(session, key) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const data = Buffer.concat([cipher.update(JSON.stringify(session)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64url');
}

function readSession(request, key) {
  const value = request.headers.get('cookie')?.split(/;\s*/).find(s => s.startsWith(cookie + '='));
  if (!value) return null;
  try {
    const data = Buffer.from(value.slice(cookie.length + 1), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    const session = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]));
    return session.until > Date.now() ? session : null;
  } catch {
    return null;
  }
}

function reply(data, status = 200, value) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  if (value !== undefined) {
    headers.set('Set-Cookie', cookie + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax' +
      (value ? '' : '; Max-Age=0'));
  }
  return Response.json(data, { status, headers });
}

const error = (status, message) => reply({ status: 'error', message }, status);
const digits = value => String(value ?? '').replace(/\D/g, '').slice(-10);

export async function handle(request, env = process.env, upstream = fetch) {
  const url = new URL(request.url);
  const method = request.method;
  const origin = request.headers.get('origin');
  // Never accept cross-site form submissions or forward arbitrary browser credentials.
  if (request.headers.get('x-rentox-web') !== '1' ||
      (origin && origin !== url.origin) || (method === 'POST' && !origin) ||
      !['same-origin', null].includes(request.headers.get('sec-fetch-site'))) {
    return error(403, 'Invalid request origin.');
  }
  const query = url.searchParams;
  const op = query.get('op');
  query.delete('op');
  if (op === 'logout' && method === 'POST') return reply({ status: 'success' }, 200, '');
  if (!Object.hasOwn(routes, op)) return error(404, 'Unknown operation.');
  const actions = {
    agentApi: { GET: 'check_status', POST: 'register_agent' },
    support: { GET: 'get_messages', POST: 'send_message' },
  };
  const action = actions[op]?.[method];
  if (actions[op] ? (!action || query.get('action') !== action) :
      method !== (reads.has(op) ? 'GET' : 'POST')) return error(405, 'Unsupported operation.');
  const clientKey = env.RENTOX_CLIENT_KEY;
  if (!clientKey || !/^[a-f\d]{64}$/i.test(env.RENTOX_SESSION_KEY || '')) {
    return error(503, 'Web service configuration is incomplete.');
  }
  const key = Buffer.from(env.RENTOX_SESSION_KEY, 'hex');
  const session = readSession(request, key);
  const signedIn = session?.kind === 'account';
  if (!publicOps.has(op) && !signedIn && !(op === 'customerReg' && session?.kind === 'registration')) {
    return error(401, 'Please sign in again.');
  }
  const path = op === 'support' ? '/admin2025/' : '/2025/';
  const target = new URL(path + routes[op], 'https://agnicarrental.com');
  if (action) target.searchParams.set('action', action);
  const fields = {
    getInvoiceData: ['bookingId'], driverDetails: ['driver_id'],
    getTripReview: ['booking_id'], getTripIncidents: ['booking_id'],
    support: ['user_phone'], agentApi: ['phone_number'], bookingStatus: ['phone_number'],
  };
  if (method === 'GET') {
    for (const field of fields[op] || []) {
      if (query.has(field)) target.searchParams.set(field, query.get(field));
    }
    if (op === 'support') {
      target.searchParams.set('user_type', 'customer');
      target.searchParams.set('reader', 'customer');
    }
    if (op === 'bookingStatus' || op === 'agentApi') target.searchParams.set('phone_number', session.phone);
    if (op === 'getInvoiceData') {
      if (signedIn) target.searchParams.set('phone', session.phone);
      else if (!query.get('token')) return error(401, 'Sign in to view this booking.');
      else target.searchParams.set('token', query.get('token'));
    }
  }
  const headers = new Headers({ Accept: 'application/json' });
  if (signedIn && !['sendOtp', 'verifyOtp', 'support'].includes(op)) {
    headers.set('Authorization', 'Bearer ' + session.token);
  } else if (op !== 'support') {
    headers.set('X-Rentox-Client-Key', clientKey);
  }
  let body, phone;
  if (method === 'POST') {
    const type = request.headers.get('content-type') || '';
    if (!/^(application\/(json|x-www-form-urlencoded)|multipart\/form-data)(;|$)/i.test(type)) {
      return error(415, 'Unsupported request format.');
    }
    headers.set('Content-Type', type);
    if (op === 'tripLiveMapping') {
      const params = new URLSearchParams(await request.text());
      headers.set('Content-Type', 'application/x-www-form-urlencoded');
      body = new URLSearchParams({ action: 'get_booking_otp', booking_id: params.get('booking_id') || '' });
    } else if (op === 'agentApi') {
      const form = await request.formData().catch(() => null);
      if (!form) return error(400, 'Invalid registration.');
      form.delete('action');
      form.set('phone_number', session.phone);
      headers.delete('Content-Type');
      body = form;
    } else if (['customerReg', 'verifyOtp', 'sendOtp', 'support', 'getCustomerData'].includes(op)) {
      const data = await request.json().catch(() => null);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return error(400, 'Invalid data.');
      headers.set('Content-Type', 'application/json');
      if (op === 'getCustomerData') {
        body = JSON.stringify({ phone_number: session.phone });
      } else if (op === 'customerReg') {
        if (digits(data.phone_number) !== session.phone) return error(403, 'Account mismatch.');
        data.phone_number = session.phone;
        delete data.reg_token;
        if (!signedIn) data.reg_token = session.token;
      } else if (op === 'support') {
        data.user_type = data.sender_type = 'customer';
        delete data.action;
      } else {
        phone = digits(data.phone);
        if (phone.length !== 10) return error(400, 'Invalid phone number.');
        body = JSON.stringify(op === 'sendOtp' ? { phone } : { phone, otp: data.otp });
      }
      body ??= JSON.stringify(data);
    } else {
      body = await request.arrayBuffer();
    }
  }
  try {
    const res = await upstream(target, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(25000) });
    if (res.status >= 500) return error(502, 'Rentox service unavailable.');
    const data = await res.json();
    if (op === 'getInvoiceData' && res.ok && !data.error) {
      const ownsBooking = signedIn && [data.mobile, data.booker_id].some(n => digits(n) === session.phone);
      const hasLink = !signedIn && data.tracking_token && data.tracking_token === query.get('token');
      if (!ownsBooking && !hasLink) return error(403, 'Booking access denied.');
      delete data.tracking_token;
    }
    if (op === 'getPaymentConfig') {
      return reply({ success: data.success, razorpay_key: data.razorpay_key }, res.status);
    }
    let nextCookie;
    if (op === 'verifyOtp' || op === 'customerReg') {
      const { token, registration_token } = data;
      delete data.token;
      delete data.registration_token;
      if (res.ok && data.status === 'success') {
        const registration = op === 'verifyOtp' && !data.is_registered;
        const credential = registration ? registration_token : token;
        if (!credential || typeof credential !== 'string') return error(502, 'Missing sign-in confirmation.');
        nextCookie = seal({
          phone: phone || session.phone, token: credential,
          kind: registration ? 'registration' : 'account',
          until: Date.now() + (registration ? 900 : 86400) * 1000,
        }, key);
      }
    }
    return reply(data, res.status, nextCookie);
  } catch {
    return error(502, 'Unable to reach the Rentox service.');
  }
}

export default { fetch: request => handle(request) };
