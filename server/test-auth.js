const crypto = require('crypto');
const email = `test-${crypto.randomBytes(4).toString('hex')}@test.com`;
const password = 'password123';

async function run() {
  const registerRes = await fetch('http://localhost:5455/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: 'Test', lastName: 'User', email, password })
  });
  console.log('Register status:', registerRes.status);
  
  const loginRes = await fetch('http://localhost:5455/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    credentials: 'include', // automatically store cookies
  });
  console.log('Login status:', loginRes.status);
  
  const loginBody = await loginRes.json();
  const cookies = loginRes.headers.get('set-cookie');
  console.log('Set-Cookie header:', cookies);
  
  // Refresh using stored cookies (fetch will send them automatically)
  let refreshRes = await fetch('http://localhost:5455/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  });
  console.log('Refresh with Cookie status:', refreshRes.status);
  if (!refreshRes.ok) console.log(await refreshRes.text());
  
  // If we can extract refresh_token from cookie manually and send it via Bearer
  const refreshTokenMatch = cookies?.match(/refresh_token=([^;]+)/);
  if (refreshTokenMatch) {
    const refreshToken = refreshTokenMatch[1];
    refreshRes = await fetch('http://localhost:5455/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${refreshToken}` }
    });
    console.log('Refresh with Bearer status:', refreshRes.status);
    if (!refreshRes.ok) console.log(await refreshRes.text());
  }
}

run().catch(console.error);
