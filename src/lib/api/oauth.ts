import type { PublicConfig } from '#lib/config.ts';

let activeWindow: Window | null = null;

function cookie(name: string) {
  return (
    document.cookie
      .split('; ')
      .find((part) => part.startsWith(name + '='))
      ?.slice(name.length + 1) ?? ''
  );
}
export function openAuthWindow(
  path: string,
  config: PublicConfig,
  onMessage: (message: string) => void,
  onSuccess?: () => void | Promise<void>,
) {
  if (activeWindow && !activeWindow.closed) {
    activeWindow.focus();
    return;
  }
  const initial = cookie('accessJS');
  const initialUser = cookie('userID');
  const authMarker = cookie('owAuthEvent');
  const popup = window.open(path, 'ow-login', 'popup,width=440,height=620');
  if (!popup) {
    onMessage('Разрешите всплывающие окна для авторизации');
    return;
  }
  activeWindow = popup;
  const until = Date.now() + config.oauthTimeoutMs;
  const timer = setInterval(() => {
    const changed =
      (cookie('accessJS') !== initial && Boolean(cookie('accessJS'))) ||
      (cookie('userID') !== initialUser && Boolean(cookie('userID'))) ||
      (cookie('owAuthEvent') !== authMarker && Boolean(cookie('owAuthEvent')));
    if (changed) {
      clearInterval(timer);
      if (activeWindow === popup) activeWindow = null;
      popup.close();
      if (onSuccess) void onSuccess();
      else location.reload();
    } else if (popup.closed || Date.now() >= until) {
      clearInterval(timer);
      if (activeWindow === popup) activeWindow = null;
      if (!popup.closed) popup.close();
      if (Date.now() >= until) onMessage('Время авторизации истекло');
    }
  }, config.oauthCheckIntervalMs);
}

export function openOAuth(
  provider: 'google' | 'yandex',
  config: PublicConfig,
  onMessage: (message: string) => void,
  onSuccess?: () => void | Promise<void>,
) {
  openAuthWindow('/api/login-popup?popup=1&provider=' + provider, config, onMessage, onSuccess);
}
