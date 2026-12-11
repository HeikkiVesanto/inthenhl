import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Read the active deployment, not the most recently uploaded or ever-used version. */
export async function activeRelease(account, script, token, fetcher = fetch) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/workers/scripts/${encodeURIComponent(script)}`;
  async function get(url, allowMissing = false) {
    const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`Cloudflare deployment-state request failed (HTTP ${response.status}) for ${script}`);
    const body = await response.json();
    if (body.success !== true) throw new Error(`Cloudflare deployment-state response was unsuccessful for ${script}`);
    return body.result;
  }
  const result = await get(`${base}/deployments`, true);
  if (result === null) return null;
  if (!Array.isArray(result.deployments)) throw new Error(`Invalid deployment list for ${script}`);
  if (result.deployments.length === 0) return null;
  const versions = result.deployments[0].versions;
  if (!Array.isArray(versions)) throw new Error(`Invalid deployment versions for ${script}`);
  if (versions.length !== 1 || versions[0].percentage !== 100) return null;
  if (typeof versions[0].version_id !== 'string') throw new Error(`Invalid deployed version ID for ${script}`);
  // A deployment may reference a version no longer available from the API.
  // Its release cannot be verified, so publish the prepared release again.
  const version = await get(`${base}/versions/${encodeURIComponent(versions[0].version_id)}`, true);
  return version?.annotations?.['workers/tag'] ?? null;
}

export async function needsDeployment(account, token, hash, force = false, fetcher = fetch) {
  if (force) return true;
  const expected = `release-${hash}`;
  const tags = await Promise.all(['inthenhl', 'inthenhl-aliases'].map(name => activeRelease(account, name, token, fetcher)));
  return tags.some(tag => tag !== expected);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, RELEASE_HASH: hash, GITHUB_OUTPUT: output } = process.env;
  if (!account || !token || !/^[a-f0-9]{64}$/.test(hash ?? '') || !output) throw new Error('Cloudflare account, token, release hash and GitHub output path are required.');
  const deploy = await needsDeployment(account, token, hash, process.env.FORCE_DEPLOY === 'true');
  appendFileSync(output, `deploy=${deploy}\n`);
  console.log(deploy ? 'The active Cloudflare release differs; deployment is needed.' : 'Both Workers already serve this release; skipping deployment.');
}
