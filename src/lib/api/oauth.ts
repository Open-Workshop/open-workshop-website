import type { PublicConfig } from '#lib/config.ts';

function cookie(name: string) {
  return (
    document.cookie
      .split('; ')
      .find((part) => part.startsWith(name + '='))
      ?.slice(name.length + 1) ?? ''
  );
}
export function openOAuth(
  provider: 'google' | 'yandex',
  config: PublicConfig,
  onMessage: (message: string) => void,
) {
  const initial = cookie('accessJS');
  const authMarker = cookie('owAuthEvent');
  const popup = window.open(
    '/api/login-popup?provider=' + provider,
    'ow-login',
    'popup,width=440,height=620',
  );
  if (!popup) {
    onMessage('Разрешите всплывающие окна для авторизации');
    return;
  }
  const until = Date.now() + config.oauthTimeoutMs;
  const timer = setInterval(() => {
    const changed =
      (cookie('accessJS') !== initial && Boolean(cookie('accessJS'))) ||
      (cookie('owAuthEvent') !== authMarker && Boolean(cookie('owAuthEvent')));
    if (changed) {
      clearInterval(timer);
      popup.close();
      location.reload();
    } else if (popup.closed || Date.now() >= until) {
      clearInterval(timer);
      if (!popup.closed) popup.close();
      onMessage('Авторизация прервана');
    }
  }, config.oauthCheckIntervalMs);
}
