export interface PublicConfig {
  origin: string;
  manager: string;
  access: string;
  storage: string;
  analyticsSiteId: string;
  analyticsScriptUrl: string;
  statusUrl: string;
  requestTimeoutMs: number;
  uploadPollIntervalMs: number;
  uploadPollTimeoutMs: number;
  sessionCheckIntervalMs: number;
  oauthCheckIntervalMs: number;
  oauthTimeoutMs: number;
  modpackDownloadIntervalMs: number;
  modpackDownloadFrameTtlMs: number;
}

export const fallbackImage = '/assets/images/image-not-found.webp';
export const fallbackAvatar = '/assets/images/no-avatar.jpg';
