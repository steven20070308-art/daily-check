const LOCAL_APP_CHECK_DEBUG_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function isLocalAppCheckDebugHost(hostname = '') {
  const normalized = String(hostname).trim().toLowerCase().replace(/^\[|\]$/g, '');
  return LOCAL_APP_CHECK_DEBUG_HOSTS.has(normalized);
}

export function enableLocalAppCheckDebugToken(globalObject = globalThis, hostname = globalObject.location?.hostname) {
  if (!isLocalAppCheckDebugHost(hostname)) return false;
  globalObject.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  return true;
}
