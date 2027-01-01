import { browserText } from '#lib/i18n/messages.ts';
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
  const width = Math.min(480, window.screen.availWidth);
  const height = Math.min(710, Math.max(100, window.screen.availHeight - 80));
  const centerX = window.screenX + window.outerWidth / 2;
  const centerY = window.screenY + window.outerHeight / 2;
  const left = Math.round(centerX - width / 2);
  const top = Math.round(centerY - (height + 80) / 2);
  const popup = window.open(
    path,
    'ow-login',
    `popup,width=${width},height=${height},left=${left},top=${top}`,
  );
  if (!popup) {
    onMessage(browserText('Разрешите всплывающие окна для авторизации'));
    return;
  }
  activeWindow = popup;
  // The actual outer size includes browser decorations, which vary by platform.
  try {
    popup.moveTo(
      Math.round(centerX - popup.outerWidth / 2),
      Math.round(centerY - popup.outerHeight / 2),
    );
  } catch {
    // Some browsers restrict window positioning.
  }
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
      if (Date.now() >= until) onMessage(browserText('Время авторизации истекло'));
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
