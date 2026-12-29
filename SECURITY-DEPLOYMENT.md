# Rentox Web deployment

Deploy the complete web-rentox project, including api/, server/ and vercel.json, to a Vercel project with web-standard Node functions enabled. Uploading dist/ alone will break login and booking. Existing browser sessions require a fresh login.

## Configuration

- Set RENTOX_CLIENT_KEY to a server-only credential accepted by the Rentox backend. Provision a separate web credential where possible. Plan coordinated rotation of the previously bundled key with mobile clients before retiring it.
- Set RENTOX_SESSION_KEY to a unique 32-byte random value encoded as 64 hex digits. Generate it in a secure environment, for example with openssl rand -hex 32. Keep it stable across instances. Rotation signs everyone out.
- Keep both values in hosting environment variables or an ignored .env.local for local development. Never use a VITE_ prefix. Isolate preview and production secrets. The upstream is the production Rentox service, so use mocks for development tests.
- Restrict the browser Google Maps key to approved origins and required APIs in Google Cloud. The Razorpay checkout key ID is public. Keep the Razorpay secret on the payments server.

## Verification

Run node --test test/security.test.js and npm run build. Verify the functions and response headers over HTTPS on the configured host. Test OTP for an existing user and a new registration, agent upload, fare search, maps, a test payment, a shared trip link, invoice printing, support and sign-out across tabs. Verify the shared link only exposes authorized information. Some additional actions on shared links now require login.

Confirm the upstream service enforces per-user access and applies appropriate OTP limits behind the proxy. Keep request bodies, authorization, cookies, query parameters and location out of logs. The fare change only covers this web client. Check web-host and origin log retention separately, including legacy mobile GET traffic. Review CSP compatibility for the actual Google Maps and payment flows before promoting a deployment.
