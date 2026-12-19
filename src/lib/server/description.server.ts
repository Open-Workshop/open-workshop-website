import sanitizeHtml from 'sanitize-html';
import { toHtml } from '#lib/description-codec.js';

export function renderDescription(value: string | null | undefined, short = false): string {
  return sanitizeHtml(toHtml(value ?? '', short), {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'details',
      'summary',
      's',
      'strike',
      'u',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'class', 'rel'],
      img: ['src', 'alt', 'class', 'loading'],
      '*': ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: 'lazy' } }),
    },
  });
}
