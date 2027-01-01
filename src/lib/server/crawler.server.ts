// Set by the trusted reverse proxy on every request. Never derive either flag
// from User-Agent, cookies, or query parameters. Neither flag is an API right.
export function crawlerPolicy(headers: Headers) {
  const status = headers.get('x-crawler-status');
  const engine = headers.get('x-crawler-engine');
  const claimed = engine !== null && engine !== 'none' && /^[a-z0-9_-]{1,40}$/.test(engine);
  return {
    indexPublic: claimed && (status === 'verified' || status === 'pending'),
    // A malformed pair is ineligible for analytics and gets normal visitor checks.
    measure:
      (status === null && engine === null) || (status === 'not_claimed' && engine === 'none'),
  };
}
