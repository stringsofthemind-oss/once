const [uuid] = process.argv.slice(2);

if (!uuid || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(uuid)) {
  console.error("Usage: node webhook-preflight.mjs YOUR-DISPOSABLE-UUID");
  process.exit(1);
}

const response = await fetch(`https://webhook.site/token/${uuid}/requests?per_page=1`, {
  headers: { Accept: "application/json" },
  redirect: "error",
  signal: AbortSignal.timeout(10_000),
}).catch(() => null);

if (!response) {
  console.error("Could not reach the request-list API from Node. Check network access and record the blocker.");
  process.exit(1);
}

if (!response.ok) {
  console.error(`Request-list API returned HTTP ${response.status}. Check fixture access and record the blocker.`);
  process.exit(1);
}

const listing = await response.json().catch(() => null);
if (!Number.isSafeInteger(listing?.total) || listing.total < 0) {
  console.error("The request-list API did not return a valid captured-request count.");
  process.exit(1);
}

console.log(`Node can read the disposable fixture. Captured requests: ${listing.total}.`);
