const ageCookie = 'ow_age_confirmed';

// Indexing applies only to public entries (visibility 0). It never writes a
// visitor's age cookie or affects the Manager and Access permission checks.
export function canShowAdult(
  indexPublic: boolean,
  visibility: number | null | undefined,
  cookies?: { get(name: string): string | undefined },
) {
  return (indexPublic && visibility === 0) || ageConfirmed(cookies);
}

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
