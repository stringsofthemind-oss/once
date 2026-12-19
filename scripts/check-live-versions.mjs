// Opt-in network check. Run scripts/check-site-surface.mjs for offline source checks.
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const { ts, mcp } = JSON.parse(read('docs/published-versions.json'));
const python = read('sdk/python/pyproject.toml').match(/^version = "([^"]+)"/m)[1];
const expected = { ts, mcp, python };
const manifest = JSON.parse(read('mcp/server.json'));
const mcpSource = JSON.parse(read('mcp/package.json'));
console.log('Release targets', expected, 'Source versions', {
  ts: JSON.parse(read('sdk/typescript/package.json')).version,
  mcp: mcpSource.version,
});
function check(label, key, value) {
  const ok = value === expected[key];
  console.log(ok ? 'OK' : 'MISMATCH', label, key, value ?? 'missing', 'expected', expected[key]);
  if (!ok) process.exitCode = 1;
}
const sourcePackage = manifest.packages.find(p => p.identifier === mcpSource.name);
if (manifest.name !== mcpSource.mcpName || manifest.version !== mcpSource.version ||
    sourcePackage?.version !== mcpSource.version) {
  console.error('MISMATCH MCP source manifest and package metadata disagree');
  process.exitCode = 1;
}
async function inspect(url, inspectBody) {
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error('HTTP ' + response.status);
    inspectBody(await response.text());
  } catch (error) {
    console.error('UNVERIFIED', url, error.message);
    process.exitCode = 1;
  }
}
await Promise.all([
  ...['sdk','mcp'].map(name => inspect('https://registry.npmjs.org/@once-agent%2f' + name + '/latest',
    body => check('npm', name === 'sdk' ? 'ts' : name, JSON.parse(body).version))),
  inspect('https://pypi.org/pypi/once-agent-sdk/json',
    body => check('PyPI','python',JSON.parse(body).info.version)),
  inspect('https://registry.modelcontextprotocol.io/v0.1/servers/' + encodeURIComponent(manifest.name) + '/versions/latest',
    body => {
      const { server } = JSON.parse(body);
      check('MCP Registry','mcp',server.version);
      check('MCP Registry npm binding','mcp',server.packages.find(p => p.identifier === '@once-agent/mcp')?.version);
    }),
  ...['/','/quickstart/'].map(path => inspect('https://onceexec.com' + path, html => {
    for (const key of Object.keys(expected)) {
      const marker = 'data-version="' + key + '">';
      check('live ' + path, key, html.split(marker)[1]?.split('<')[0].trim());
    }
  })),
]);
