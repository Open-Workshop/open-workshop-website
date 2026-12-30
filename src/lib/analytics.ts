import type { PublicConfig } from './config';
import type { Session } from './api/types';
import type { Language, LanguagePicker } from './i18n/locale';

type Props = Record<string, string | number | boolean | null>;
interface Tracker {
  event: (name: string, properties: Props) => void;
  identify: (id: string, traits?: Props) => void;
  clearUserId: () => void;
  onReady?: (ready: (api: Tracker) => void) => void;
}
let tracker: Tracker | undefined;
let pending: [string, Props][] = [];
let started = false;
let disabled = false;
const experimentKey = 'ow_website_ui_202612';
// The same module is served to both cohorts, including full legacy page loads.
const activityUrl = '/_app/ow-active-v1.js';
function uiAssignment() {
  if (typeof document === 'undefined') return;
  return document.cookie
    .split('; ')
    .find((part) => part.startsWith('ow_ui='))
    ?.slice(6);
}
export function trackInterfacePage(language: Language, confirmed: boolean) {
  const assignment = uiAssignment();
  const props = { ui_language: language, language_source: confirmed ? 'saved' : 'auto' };
  // Keep the experiment's existing page count and exclude manual comparison links.
  if (assignment === 'new') track('ow_ui_pageview', { variant: 'new', ...props });
  else if (!assignment) track('ow_language_view', props);
}
export function trackLanguageChoice(from: Language, to: Language, picker: LanguagePicker) {
  const assignment = uiAssignment();
  if (assignment && assignment !== 'new') return;
  track('ow_language_choice', {
    previous_language: from,
    ui_language: to,
    picker,
    action: from === to ? 'confirm' : 'switch',
  });
}
function send(name: string, properties: Props) {
  if (disabled) return;
  if (tracker) {
    try {
      tracker.event(name, properties);
      return;
    } catch {}
  }
  if (pending.length < 30) pending.push([name, properties]);
}
export function track(name: string, properties: Props = {}) {
  if (name === 'mod_download_click' && uiAssignment() === 'new')
    send('ow_ui_download', { ...properties, variant: 'new' });
  send(name, properties);
}
let currentSession: Session | undefined;

function applyIdentity(session: Session) {
  const identity = String(session.id ?? '');
  try {
    const previous = localStorage.getItem('ow-analytics-user-id');
    if (identity) {
      localStorage.setItem('rybbit-user-id', identity);
      localStorage.setItem('ow-analytics-user-id', identity);
    } else if (session.known) {
      localStorage.removeItem('rybbit-user-id');
      localStorage.removeItem('ow-analytics-user-id');
      if (previous) track('logout', { reason: 'session_invalid', account_id: previous });
    }
  } catch {}
  if (!tracker) return;
  if (identity)
    tracker.identify(identity, {
      username: session.profile?.username ?? '',
      grade: session.profile?.grade ?? '',
    });
  else if (session.known) tracker.clearUserId();
  const marker = document.cookie
    .split('; ')
    .find((part) => part.startsWith('owAuthEvent='))
    ?.slice('owAuthEvent='.length);
  const match = marker?.match(/^(login|linked)\.(google|yandex|password)\.(\d+)\.([a-f0-9]{16})$/);
  if (match && match[3] === identity) {
    try {
      if (localStorage.getItem('ow-analytics-last-auth-event') !== match[4]) {
        track(match[1] === 'linked' ? 'auth_method_linked' : 'login', { method: match[2] });
        localStorage.setItem('ow-analytics-last-auth-event', match[4]);
      }
    } catch {}
  }
}
export function initAnalytics(config: PublicConfig, session: Session) {
  disabled = config.analyticsSiteId === 'disabled';
  if (disabled) {
    pending = [];
    return;
  }
  currentSession = session;
  applyIdentity(session);
  if (started) return;
  started = true;
  const url = new URL(config.analyticsScriptUrl);
  url.searchParams.set('siteId', config.analyticsSiteId);
  const script = document.createElement('script');
  script.async = true;
  script.src = url.href;
  function ready(api: Tracker) {
    if (tracker) return;
    tracker = api;
    if (uiAssignment() === 'new') {
      track('feature_flag_exposure', { key: experimentKey, value: 'new', reason: 'variant' });
      void import(/* @vite-ignore */ activityUrl)
        .then(({ measureActiveTime }) => {
          measureActiveTime((active_ms: number) => {
            if (uiAssignment() === 'new') send('ow_ui_active', { variant: 'new', active_ms });
          });
        })
        .catch(() => {
          // A blocked analytics module must not affect navigation.
        });
    }
    if (currentSession) applyIdentity(currentSession);
    const queued = pending;
    pending = [];
    for (const event of queued) send(...event);
  }
  script.onload = () => {
    // Rybbit replaces its temporary queue object after fetching the site configuration.
    const api = (window as Window & { rybbit?: Tracker }).rybbit;
    if (api?.onReady) api.onReady(ready);
    else if (api) ready(api);
  };
  document.head.appendChild(script);
}
export function logoutAnalytics(session: Session) {
  if (session.id) track('logout', { reason: 'manual', account_id: String(session.id) });
  try {
    localStorage.removeItem('rybbit-user-id');
    localStorage.removeItem('ow-analytics-user-id');
  } catch {}
  tracker?.clearUserId();
}
