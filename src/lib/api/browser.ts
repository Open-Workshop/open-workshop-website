import { browserText } from '#lib/i18n/messages.ts';
import createClient from 'openapi-fetch';
import type { paths as ManagerPaths } from './manager';
import type { PublicConfig } from '#lib/config.ts';

export function managerClient(config: PublicConfig) {
  return createClient<ManagerPaths>({ baseUrl: config.manager, credentials: 'include' });
}
export function checked<T>(result: {
  data?: T;
  error?: unknown;
  response: Response;
}): T | undefined {
  if (!result.response.ok) {
    const detail =
      result.error && typeof result.error === 'object' && 'detail' in result.error
        ? result.error.detail
        : null;
    throw new Error(
      typeof detail === 'string'
        ? detail
        : browserText('Ошибка сервиса ({0})', result.response.status),
      { cause: result.error },
    );
  }
  return result.data;
}
