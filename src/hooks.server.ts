import type { Handle } from '@sveltejs/kit/hooks';
import { loadSession } from '#lib/server/session.server.ts';
import { config } from '#lib/server/config.server.ts';

export const handle: Handle=async ({event,resolve})=>{
  config();
  event.locals.getSession=()=>event.locals.session ??= loadSession(event);
  return resolve(event);
};
