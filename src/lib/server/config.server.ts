import type { PublicConfig } from '#lib/config.ts';

export function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Required setting is missing: ${name}`);
  return value;
}

function url(name: string): string {
  const value = new URL(required(name));
  if (value.protocol !== 'http:' && value.protocol !== 'https:')
    throw new Error(`Invalid HTTP URL: ${name}`);
  return value.href.replace(/\/$/, '');
}
export function positive(name: string): number {
  const value = Number(required(name));
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ' + name);
  return value;
}

export function config(): PublicConfig & {
  managerInternal: string;
  accessInternal: string;
  requestTimeoutMs: number;
} {
  const requestTimeoutMs = positive('OW_REQUEST_TIMEOUT_MS');
  return {
    origin: url('OW_SITE_ORIGIN'),
    manager: url('OW_MANAGER_URL'),
    access: url('OW_ACCESS_URL'),
    storage: url('OW_STORAGE_URL'),
    managerInternal: url('OW_INTERNAL_MANAGER_URL'),
    accessInternal: url('OW_INTERNAL_ACCESS_URL'),
    analyticsSiteId: required('OW_RYBBIT_SITE_ID'),
    analyticsScriptUrl: url('OW_RYBBIT_SCRIPT_URL'),
    statusUrl: url('OW_STATUS_URL'),
    requestTimeoutMs,
    uploadPollIntervalMs: positive('OW_UPLOAD_POLL_INTERVAL_MS'),
    uploadPollTimeoutMs: positive('OW_UPLOAD_POLL_TIMEOUT_MS'),
    sessionCheckIntervalMs: positive('OW_SESSION_CHECK_INTERVAL_MS'),
    oauthCheckIntervalMs: positive('OW_OAUTH_CHECK_INTERVAL_MS'),
    oauthTimeoutMs: positive('OW_OAUTH_TIMEOUT_MS'),
    modpackDownloadIntervalMs: positive('OW_MODPACK_DOWNLOAD_INTERVAL_MS'),
    modpackDownloadFrameTtlMs: positive('OW_MODPACK_DOWNLOAD_FRAME_TTL_MS'),
  };
}

export function publicConfig(): PublicConfig {
  const { managerInternal, accessInternal, ...settings } = config();
  return settings;
}
