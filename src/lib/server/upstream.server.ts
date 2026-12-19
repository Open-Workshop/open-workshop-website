import { error } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import createClient from 'openapi-fetch';
import type { paths as ManagerPaths } from '#lib/api/manager.d.ts';
import type { paths as AccessPaths } from '#lib/api/access.d.ts';
import { config } from './config.server';

const SESSION_COOKIES = new Set(['accessToken','loginJS','accessJS','userID']);

export class UpstreamError extends Error {
  constructor(public status: number, public payload: unknown) {
    super(typeof payload === 'object' && payload && 'detail' in payload && typeof payload.detail === 'string'
      ? payload.detail : 'Сервис временно недоступен');
  }
}

export function failUpstream(cause: unknown): never {
  if (cause instanceof UpstreamError) {
    const status = cause.status >= 400 && cause.status <= 599 ? cause.status : 502;
    error(status, cause.message);
  }
  throw cause;
}

export function scopedCookieHeader(event: RequestEvent): string {
  return event.cookies.getAll().filter(cookie=>SESSION_COOKIES.has(cookie.name))
    .map(cookie=>`${cookie.name}=${encodeURIComponent(cookie.value)}`).join('; ');
}

export function requestClients(event: RequestEvent) {
  const settings = config();
  const headers = {cookie:scopedCookieHeader(event), accept:'application/json'};
  const transport: typeof fetch = async (input, init) => {
    try {
      return await fetch(input, {...init, redirect:'error', signal:AbortSignal.timeout(settings.requestTimeoutMs)});
    } catch (cause) {
      throw new UpstreamError(503, {detail:'Сервис временно недоступен'});
    }
  };
  return {
    manager:createClient<ManagerPaths>({baseUrl:settings.managerInternal, headers, fetch:transport}),
    access:createClient<AccessPaths>({baseUrl:settings.accessInternal, headers, fetch:transport})
  };
}
export function unwrap<T>(result: {data?: T; error?: unknown; response: Response}): T {
  if (!result.response.ok || result.data === undefined) throw new UpstreamError(result.response.status, result.error);
  return result.data;
}
