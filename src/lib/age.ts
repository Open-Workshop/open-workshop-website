const ageCookie = 'ow_age_confirmed';

export function ageConfirmed(cookies?: { get(name: string): string | undefined }) {
  if (cookies) return cookies.get(ageCookie) === '1';
  return typeof document !== 'undefined' && document.cookie.split('; ').includes(ageCookie + '=1');
}

export function confirmAge() {
  document.cookie =
    ageCookie +
    '=1; Path=/; Max-Age=31536000; SameSite=Lax' +
    (location.protocol === 'https:' ? '; Secure' : '');
  return ageConfirmed();
}
