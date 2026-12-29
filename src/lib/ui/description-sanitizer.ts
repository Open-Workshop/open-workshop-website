import { descriptionBlocks, previewText } from '#lib/description-codec.js';
import DOMPurify from 'dompurify';

export function sanitizeDescription(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'br',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'strong',
      'em',
      'u',
      's',
      'strike',
      'a',
      'img',
      'span',
      'ul',
      'ol',
      'li',
      'blockquote',
      'pre',
      'code',
      'table',
      'tbody',
      'thead',
      'tr',
      'td',
      'th',
      'hr',
    ],
    ALLOWED_ATTR: ['class', 'href', 'src', 'alt'],
    ALLOW_DATA_ATTR: false,
  });
}

function template(html: string) {
  const el = document.createElement('template');
  el.innerHTML = html;
  return el;
}

export function splitHtml(html: string) {
  return Array.from(template(html).content.children, (element) => element.outerHTML);
}

// Only the final response has passed the translator's markup checks.
function originalResources(html: string) {
  const fragment = template(html).content;
  return new Set(
    Array.from(
      fragment.querySelectorAll('img, a'),
      (el) => el.tagName + ':' + el.getAttribute(el.tagName === 'IMG' ? 'src' : 'href'),
    ),
  );
}

function restrictResources(html: string, allowed: Set<string>) {
  const el = template(html);
  for (const img of el.content.querySelectorAll('img')) {
    if (!allowed.has('IMG:' + img.getAttribute('src'))) img.remove();
    else img.loading = 'lazy';
  }
  for (const a of el.content.querySelectorAll('a')) {
    if (!allowed.has('A:' + a.getAttribute('href'))) a.removeAttribute('href');
  }
  return el.innerHTML;
}

export function createDescriptionPreview(originalHtml: string) {
  let previous: string[] = [];
  let rendered: string[] = [];
  let resources: Set<string> | undefined;
  return (text: string) => {
    // Reuse finished blocks, especially images, as the last paragraph grows.
    const blocks = descriptionBlocks(previewText(text)).map((block) => block.html);
    rendered = blocks.map((block, i) => {
      if (block === previous[i]) return rendered[i];
      const safe = sanitizeDescription(block);
      if (!safe.includes('<img ') && !safe.includes('<a ')) return safe;
      resources ??= originalResources(originalHtml);
      return restrictResources(safe, resources);
    });
    previous = blocks;

    return rendered;
  };
}
