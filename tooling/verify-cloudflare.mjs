import { activeRelease } from './cloudflare-state.mjs';

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!/^[a-f0-9]{32}$/i.test(account ?? '') || !token) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the production environment secrets.');

async function get(path) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Cloudflare access check failed (HTTP ${response.status}); check token scope, account and expiry.`);
  const body = await response.json();
  if (body.success !== true) throw new Error('Cloudflare rejected the access check.');
  return body.result;
}

const zones = await get(`/zones?name=inthenhl.com&account.id=${encodeURIComponent(account)}`);
if (!Array.isArray(zones) || zones.length !== 1 || zones[0].name !== 'inthenhl.com' || zones[0].account?.id !== account || zones[0].status !== 'active') {
  throw new Error('The token must expose the active inthenhl.com zone in the selected account.');
}
const workers = await get(`/accounts/${account}/workers/scripts`);
if (!Array.isArray(workers)) throw new Error('Unexpected Workers response.');
for (const name of ['inthenhl', 'inthenhl-aliases']) {
  if (!workers.some(worker => worker.id === name)) {
    console.log(`${name}: not created yet; first deployment will create it.`);
  } else {
    const tag = await activeRelease(account, name, token);
    console.log(`${name}: readable${tag ? ', release tag present' : ', no managed release tag yet'}.`);
  }
}
console.log('PASS: selected account Workers read access and the active inthenhl.com zone are verified. No changes were made.');
console.log('Write permission is configured in the token but is not exercised by this read-only check. Production publishing remains separately gated.');
