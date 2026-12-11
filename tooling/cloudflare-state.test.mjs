import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeRelease, needsDeployment } from './cloudflare-state.mjs';
const ok = result => ({ ok: true, status: 200, json: async () => ({ success: true, result }) });
function api(tag = 'release-A', aliasTag = tag) {
  return async url => url.endsWith('/deployments')
    ? ok({ deployments: [{ versions: [{ version_id: 'active', percentage: 100 }] }, { versions: [{ version_id: 'older', percentage: 100 }] }] })
    : ok({ annotations: { 'workers/tag': url.includes('inthenhl-aliases') ? aliasTag : tag } });
}
test('skip only when both current deployments match', async () => {
  assert.equal(await needsDeployment('account', 'secret', 'A', false, api()), false);
  assert.equal(await needsDeployment('account', 'secret', 'A', false, api('release-A', 'release-B')), true);
});
test('A to B to A reversion compares current B and deploys A again', async () => {
  assert.equal(await needsDeployment('account', 'secret', 'A', false, api('release-B')), true);
});
test('first deployment and gradual or untagged deployments require a release', async () => {
  assert.equal(await activeRelease('account', 'script', 'secret', async () => ({ status: 404 })), null);
  assert.equal(await activeRelease('account', 'script', 'secret', async () => ok({ deployments: [{ versions: [{ version_id: 'v1', percentage: 50 }, { version_id: 'v2', percentage: 50 }] }] })), null);
  assert.equal(await needsDeployment('account', 'secret', 'A', false, api('unmanaged')), true);
});
test('authorization failure stops safely; force deliberately bypasses comparison', async () => {
  await assert.rejects(activeRelease('account', 'script', 'secret', async () => ({ ok: false, status: 403 })), /HTTP 403/);
  assert.equal(await needsDeployment('account', 'secret', 'A', true, async () => { throw Error('not called'); }), true);
});
test('a missing active version requires redeployment; permission failures still stop', async () => {
  const missingVersion = async url => url.endsWith('/deployments')
    ? ok({ deployments: [{ versions: [{ version_id: 'missing', percentage: 100 }] }] })
    : { ok: false, status: 404 };
  assert.equal(await needsDeployment('account', 'secret', 'A', false, missingVersion), true);
  await assert.rejects(activeRelease('account', 'script', 'secret', async url => url.endsWith('/deployments')
    ? ok({ deployments: [{ versions: [{ version_id: 'private', percentage: 100 }] }] })
    : { ok: false, status: 403 }), /HTTP 403/);
});
