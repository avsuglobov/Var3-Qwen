/* Safe, deterministic requestfailed diagnostics for the UI audit. */
export function requestFailureRecord(request) {
  let pathname = "(invalid-url)";
  try {
    pathname = new URL(request.url()).pathname;
  } catch {
    // Never expose an unparseable/raw request URL.
  }
  const rawError = request.failure()?.errorText ?? "";
  const error = typeof rawError === "string" && /^net::ERR_[A-Z0-9_]+$/.test(rawError)
    ? rawError
    : "unknown";
  return {
    method: request.method(),
    resourceType: request.resourceType(),
    path: pathname,
    error
  };
}

export function drainRequestFailures(audit) {
  if (!audit || !Array.isArray(audit.requestFailures)) return [];
  return audit.requestFailures.splice(0);
}
