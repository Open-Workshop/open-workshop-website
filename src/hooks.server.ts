import type { Handle } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import { loadSession } from '#lib/server/session.server.ts';
import { config } from '#lib/server/config.server.ts';

export const handle: Handle=async ({event,resolve})=>{
  config();
  const path=event.url.pathname;
  if(path==='/index'||path==='/index.html')redirect(308,'/'+event.url.search);
  if(path.endsWith('.html')&&path!=='/index.html')redirect(308,path.slice(0,-5)+event.url.search);
  if(path==='/tags'){
    const game=event.url.searchParams.get('game_id')??event.url.searchParams.get('game');
    redirect(302,game&&/^\d+$/.test(game)?'/game/'+game+'/edit':'/?kind=game');
  }
  event.locals.getSession=()=>event.locals.session ??= loadSession(event);
  return resolve(event);
};
