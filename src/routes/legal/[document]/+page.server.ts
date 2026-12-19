import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import cookies from '#lib/legal/cookies.json';
import copyright from '#lib/legal/copyright.json';
import license from '#lib/legal/license.json';
import privacy from '#lib/legal/privacy-policy.json';
import rules from '#lib/legal/site-rules.json';
const documents: Record<string, { title: string; content: string }> = {
  cookies: cookies,
  copyright: copyright,
  license: license,
  'privacy-policy': privacy,
  'site-rules': rules,
};
export const load: PageServerLoad = ({ params }) => {
  const document = documents[params.document];
  if (!document) error(404, 'Документ не найден');
  return document;
};
