function normalizeText(value) {
  return String(value || '').replace(/\r\n?/g, '\n');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeUrl(value) {
  let raw = String(value || '').trim();
  if (/^https?%3A%2F%2F/i.test(raw)) {
    try {
      raw = decodeURIComponent(raw);
    } catch {
      return '';
    }
  }
  if (raw === '') return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw.replace(/^\/+/, '')}`;
}

function normalizeCodeBlockText(text) {
  return normalizeText(text).replace(/^\n/, '').replace(/\n$/, '');
}

function renderLink(href, label) {
  const safeHref = normalizeUrl(href);
  const safeLabel = label || escapeHtml(safeHref);
  if (safeHref === '') return escapeHtml(safeLabel);
  return `<a class="tag-link" href="${escapeHtml(safeHref)}">${safeLabel}</a>`;
}

function findNextInlineMatch(text) {
  const patterns = [
    { type: 'bb-url', regex: /\[url=([^\]\n]+)]([\s\S]*?)\[\/url]/i },
    { type: 'md-url', regex: /\[(.+?)]\((https?:\/\/.+?)\)/i },
    { type: 'bb-img', regex: /\[img(?:=([^\]]+))?](.*?)\[\/img]/i },
    { type: 'bb-code', regex: /\[code]([^\n]*?)\[\/code]/i },
    { type: 'md-code', regex: /`([^`\n]+?)`/ },
    { type: 'bb-bold', regex: /\[b]([\s\S]*?)\[\/b]/i },
    { type: 'md-bold', regex: /\*\*([\s\S]*?)\*\*/ },
    { type: 'bb-italic', regex: /\[i]([\s\S]*?)\[\/i]/i },
    { type: 'md-italic', regex: /(^|[^\*])\*([^*\n][\s\S]*?)\*(?!\*)/ },
    { type: 'bb-underline', regex: /\[u]([\s\S]*?)\[\/u]/i },
    { type: 'bb-strike', regex: /\[strike]([\s\S]*?)\[\/strike]/i },
    { type: 'bb-spoiler', regex: /\[spoiler]([\s\S]*?)\[\/spoiler]/i },
    { type: 'raw-url', regex: /https?:\/\/[^\s<\]]+/i },
  ];

  /** @type {{ type: string, match: RegExpExecArray } | null} */
  let best = null;

  for (const pattern of patterns) {
    const match = pattern.regex.exec(text);
    if (!match) continue;
    if (!best || match.index < best.match.index) {
      best = { type: pattern.type, match };
    }
  }

  return best;
}

function inlineSyntaxToHtml(text, insideLink = false) {
  let remaining = normalizeText(text);
  let html = '';

  while (remaining.length > 0) {
    const next = findNextInlineMatch(remaining);
    if (!next) {
      html += escapeHtml(remaining);
      break;
    }

    const before = remaining.slice(0, next.match.index);
    html += escapeHtml(before);

    if (next.type === 'bb-url') {
      const label = inlineSyntaxToHtml(next.match[2], true);
      html += insideLink ? label : renderLink(next.match[1], label);
    } else if (next.type === 'md-url') {
      const label = inlineSyntaxToHtml(next.match[1], true);
      html += insideLink ? label : renderLink(next.match[2], label);
    } else if (next.type === 'bb-img') {
      const src = normalizeUrl(next.match[1] || next.match[2]);
      if (src) {
        html += `<img class="img-desc" src="${escapeHtml(src)}" alt="">`;
      }
    } else if (next.type === 'bb-code' || next.type === 'md-code') {
      html += `<code>${escapeHtml(next.match[1])}</code>`;
    } else if (next.type === 'bb-bold' || next.type === 'md-bold') {
      html += `<strong>${inlineSyntaxToHtml(next.match[1], insideLink)}</strong>`;
    } else if (next.type === 'bb-italic') {
      html += `<em>${inlineSyntaxToHtml(next.match[1], insideLink)}</em>`;
    } else if (next.type === 'md-italic') {
      html += `${escapeHtml(next.match[1])}<em>${inlineSyntaxToHtml(next.match[2], insideLink)}</em>`;
    } else if (next.type === 'bb-underline') {
      html += `<u>${inlineSyntaxToHtml(next.match[1], insideLink)}</u>`;
    } else if (next.type === 'bb-strike') {
      html += `<s>${inlineSyntaxToHtml(next.match[1], insideLink)}</s>`;
    } else if (next.type === 'bb-spoiler') {
      html += `<span class="spoiler">${inlineSyntaxToHtml(next.match[1], insideLink)}</span>`;
    } else if (next.type === 'raw-url') {
      let label = next.match[0];
      try {
        label = new URL(next.match[0]).hostname;
      } catch (error) {
        label = next.match[0];
      }
      html += insideLink ? escapeHtml(label) : renderLink(next.match[0], escapeHtml(label));
    }

    remaining = remaining.slice(next.match.index + next.match[0].length);
  }

  return html;
}

function renderParagraph(lines) {
  const html = lines
    .map(function (line) {
      return inlineSyntaxToHtml(line);
    })
    .join('<br>');

  return html.trim() === '' ? '' : `<p>${html}</p>`;
}

function renderHeading(line) {
  const match = line.trim().match(/^\[h([1-6])](.*?)\[\/h\1]$/i);
  if (!match) return '';
  return `<h${match[1]}>${inlineSyntaxToHtml(match[2])}</h${match[1]}>`;
}

function renderImage(line) {
  const match = line.trim().match(/^\[img(?:=([^\]]+))?](.*?)\[\/img]$/i);
  if (!match) return '';
  const src = normalizeUrl(match[1] || match[2]);
  if (!src) return '';
  return `<p><img class="img-desc" src="${escapeHtml(src)}" alt=""></p>`;
}

function collectCodeBlock(lines, startIndex) {
  const firstLine = lines[startIndex];
  const openMatch = firstLine.match(/^\s*\[code](.*)$/i);
  if (!openMatch) {
    return { nextIndex: startIndex + 1, html: renderParagraph([firstLine]) };
  }

  const contentLines = [];
  let currentLine = openMatch[1] || '';
  let index = startIndex;

  while (index < lines.length) {
    const closeIndex = currentLine.search(/\[\/code]/i);
    if (closeIndex >= 0) {
      contentLines.push(currentLine.slice(0, closeIndex));
      break;
    }

    contentLines.push(currentLine);
    index += 1;
    currentLine = lines[index] || '';
  }

  const code = escapeHtml(normalizeCodeBlockText(contentLines.join('\n')));
  return {
    nextIndex: Math.min(index + 1, lines.length),
    html: `<pre><code>${code}</code></pre>`,
  };
}

function collectSimpleList(lines, startIndex, markerRegex) {
  const items = [];
  let index = startIndex;

  while (index < lines.length) {
    const line = lines[index];
    if (!markerRegex.test(line.trim())) break;
    items.push(line.trim().replace(markerRegex, '').trim());
    index += 1;
  }

  return {
    nextIndex: index,
    html: items.length
      ? `<ul>${items
          .map(function (item) {
            return `<li>${inlineSyntaxToHtml(item)}</li>`;
          })
          .join('')}</ul>`
      : '',
  };
}

function collectTaggedList(lines, startIndex) {
  const items = [];
  let index = startIndex + 1;
  let currentItem = '';

  while (index < lines.length) {
    const rawLine = lines[index];
    const trimmed = rawLine.trim();

    if (/^\[\/list]$/i.test(trimmed)) {
      if (currentItem !== '') items.push(currentItem);
      return {
        nextIndex: index + 1,
        html: items.length
          ? `<ul>${items
              .map(function (item) {
                return `<li>${inlineSyntaxToHtml(item)}</li>`;
              })
              .join('')}</ul>`
          : '',
      };
    }

    if (/^\[\*]/.test(trimmed)) {
      if (currentItem !== '') items.push(currentItem);
      currentItem = trimmed.replace(/^\[\*]\s*/, '');
    } else if (currentItem !== '') {
      currentItem += `\n${rawLine}`;
    }

    index += 1;
  }

  if (currentItem !== '') items.push(currentItem);

  return {
    nextIndex: lines.length,
    html: items.length
      ? `<ul>${items
          .map(function (item) {
            return `<li>${inlineSyntaxToHtml(item)}</li>`;
          })
          .join('')}</ul>`
      : '',
  };
}

function renderTable(raw) {
  return escapeHtml(raw)
    .replace(/\[table\]/gi, '<table>')
    .replace(/\[\/table\]/gi, '</table>')
    .replace(/\[tr\]/gi, '<tr>')
    .replace(/\[\/tr\]/gi, '</tr>')
    .replace(/\[td\]/gi, '<td>')
    .replace(/\[\/td\]/gi, '</td>');
}

function collectTable(lines, startIndex) {
  const collected = [];
  let index = startIndex;

  while (index < lines.length) {
    collected.push(lines[index]);
    if (/\[\/table]/i.test(lines[index])) {
      return {
        nextIndex: index + 1,
        html: renderTable(collected.join('\n')),
      };
    }
    index += 1;
  }

  return {
    nextIndex: lines.length,
    html: renderTable(collected.join('\n')),
  };
}

function collectQuote(lines, startIndex) {
  const firstLine = lines[startIndex];
  const openMatch = firstLine.trim().match(/^\[quote(?:=(.*?))?](.*)$/i);
  if (!openMatch) {
    return { nextIndex: startIndex + 1, html: renderParagraph([firstLine]) };
  }

  const title = openMatch[1] ? openMatch[1].trim() : '';
  const contentLines = [];
  let currentLine = openMatch[2] || '';
  let index = startIndex;

  while (index < lines.length) {
    const closeIndex = currentLine.search(/\[\/quote]/i);
    if (closeIndex >= 0) {
      const beforeClose = currentLine.slice(0, closeIndex);
      if (beforeClose !== '') contentLines.push(beforeClose);
      break;
    }

    if (currentLine !== '' || index !== startIndex) {
      contentLines.push(currentLine);
    }
    index += 1;
    currentLine = lines[index] || '';
  }

  const titleHtml = title !== '' ? `<p><strong>${inlineSyntaxToHtml(title)}</strong></p>` : '';
  const contentHtml = renderBlocks(contentLines.join('\n'), false);

  return {
    nextIndex: Math.min(index + 1, lines.length),
    html: `<blockquote>${titleHtml}${contentHtml}</blockquote>`,
  };
}

function descriptionBlocks(text) {
  const lines = normalizeText(text).split('\n');
  const offsets = [];
  let position = 0;
  for (const line of lines) {
    offsets.push(position);
    position += line.length + 1;
  }
  const blocks = [];
  let index = 0;
  let paragraphStart = -1;

  function add(start, end, html, kind) {
    if (!html) return;
    blocks.push({
      from: offsets[start],
      to: offsets[end - 1] + lines[end - 1].length,
      html,
      kind,
    });
  }
  function flushParagraph(end) {
    if (paragraphStart < 0) return;
    add(paragraphStart, end, renderParagraph(lines.slice(paragraphStart, end)), 'paragraph');
    paragraphStart = -1;
  }

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph(index);
      index++;
      continue;
    }

    let rendered;
    let kind = 'block';
    if (/^\[h[1-6]].*\[\/h[1-6]]$/i.test(trimmed)) {
      rendered = { nextIndex: index + 1, html: renderHeading(line) };
    } else if (/^\[img(?:=.*?)?].*\[\/img]$/i.test(trimmed)) {
      rendered = { nextIndex: index + 1, html: renderImage(line) };
    } else if (/^\[code]/i.test(trimmed)) {
      rendered = collectCodeBlock(lines, index);
    } else if (/^\[quote(?:=.*?)?]/i.test(trimmed)) {
      rendered = collectQuote(lines, index);
    } else if (/^\[list]$/i.test(trimmed)) {
      rendered = collectTaggedList(lines, index);
    } else if (/^\*\s+/.test(trimmed)) {
      rendered = collectSimpleList(lines, index, /^\*\s+/);
    } else if (/^\[table]/i.test(trimmed)) {
      rendered = collectTable(lines, index);
    } else if (/^\[hr(?:\s*\/)?]$/i.test(trimmed) || /^\[hr].*\[\/hr]$/i.test(trimmed)) {
      rendered = { nextIndex: index + 1, html: '<hr>' };
    }

    if (rendered) {
      flushParagraph(index);
      add(index, rendered.nextIndex, rendered.html, kind);
      index = rendered.nextIndex;
    } else {
      if (paragraphStart < 0) paragraphStart = index;
      index++;
    }
  }
  flushParagraph(index);
  return blocks;
}

function renderBlocks(text, short) {
  const html = descriptionBlocks(text)
    .map((block) => block.html)
    .join('');
  return short ? html.replace(/(?:<p><br><\/p>\s*)+/g, '') : html;
}

// Balance a display copy only. The next chunk continues the untouched source.
function previewText(value) {
  let text = normalizeText(value).replace(/\[\/?(?:[a-z0-9*]+(?:=[^\]\n]*)?)?$/i, '');
  const open = [];
  for (const match of text.matchAll(
    /\[(\/?)(h[1-6]|b|i|u|strike|spoiler|code|url|img|list|quote|table|tr|td)(?:=[^\]\n]*)?]/gi,
  )) {
    const name = match[2].toLowerCase();
    const top = open.at(-1);
    if (top && (top.name === 'code' || top.name === 'img') && name !== top.name) continue;
    if (match[1]) {
      if (top?.name === name) open.pop();
    } else if (top?.name !== 'code' && top?.name !== 'img') {
      open.push({ name, start: match.index, end: match.index + match[0].length });
    }
  }
  for (const tag of open.reverse()) {
    // A partial address must never become an image request or a link label.
    if (tag.name === 'img' || tag.end >= text.length) text = text.slice(0, tag.start);
    else text += (tag.name === 'list' ? '\n' : '') + '[/' + tag.name + ']';
  }
  return text;
}

function shortText(value, imageLabel = '') {
  const html = renderBlocks(value || '', true);
  return (
    html
      .replace(/<img\b[^>]*>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/[^\s]+/g, ' ')
      .replace(
        /&(?:amp|lt|gt|quot|#39);/g,
        (entity) =>
          ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[entity],
      )
      .replace(/\s+/g, ' ')
      .trim() || (/<img\b/i.test(html) ? imageLabel : '')
  );
}

export {
  previewText,
  normalizeText,
  normalizeUrl,
  renderBlocks as toHtml,
  descriptionBlocks,
  findNextInlineMatch,
  inlineSyntaxToHtml,
  shortText,
};
