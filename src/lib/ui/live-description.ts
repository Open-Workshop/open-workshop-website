import {
  StateEffect,
  StateField,
  type Range,
  type EditorState,
  type Extension,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import DOMPurify from 'dompurify';
import {
  descriptionBlocks,
  findNextInlineMatch,
  inlineSyntaxToHtml,
} from '#lib/description-codec.js';

type Fragment = { from: number; to: number; html: string; block: boolean; source: string };

function parseFragments(text: string): Fragment[] {
  const fragments: Fragment[] = [];
  for (const block of descriptionBlocks(text)) {
    if (block.kind !== 'paragraph') {
      // Standalone structured blocks, including tables, quotes and code,
      // remain a single editable unit.
      fragments.push({
        from: block.from,
        to: block.to,
        html: block.html,
        block: true,
        source: text.slice(block.from, block.to),
      });
      continue;
    }
    let offset = block.from;
    for (const line of text.slice(block.from, block.to).split('\n')) {
      let cursor = 0;
      while (cursor < line.length) {
        const next = findNextInlineMatch(line.slice(cursor));
        if (!next) break;
        const from = cursor + next.match.index;
        const to = from + next.match[0].length;
        fragments.push({
          from: offset + from,
          to: offset + to,
          html: inlineSyntaxToHtml(line.slice(from, to)),
          block: false,
          source: line.slice(from, to),
        });
        cursor = to;
      }
      offset += line.length + 1;
    }
  }
  return fragments;
}

// Inline formatting is often short enough to keep in the editor's original
// text flow. Richer elements are rendered by the same codec as the public page.
class PreviewWidget extends WidgetType {
  constructor(readonly fragment: Fragment) {
    super();
  }

  eq(other: PreviewWidget) {
    return (
      this.fragment.html === other.fragment.html &&
      this.fragment.source === other.fragment.source &&
      this.fragment.from === other.fragment.from &&
      this.fragment.to === other.fragment.to &&
      this.fragment.block === other.fragment.block
    );
  }

  toDOM(view: EditorView) {
    const wrapper: HTMLElement = document.createElement(this.fragment.block ? 'div' : 'span');
    wrapper.className =
      'live-bbcode-preview description' + (this.fragment.block ? ' block' : ' inline');
    wrapper.innerHTML = DOMPurify.sanitize(this.fragment.html, {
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
    for (const link of wrapper.querySelectorAll('a')) {
      link.removeAttribute('href');
    }
    for (const image of wrapper.querySelectorAll('img')) {
      image.decoding = 'async';
      image.draggable = false;
      image.addEventListener('load', () => view.requestMeasure());
      image.addEventListener('error', () => view.requestMeasure());
    }
    // Clicking a rendered element reveals precisely that source range.
    let touchStart: { x: number; y: number } | undefined;
    const reveal = (event: PointerEvent) => {
      if (view.state.readOnly) return;
      let anchor = this.fragment.from;
      const visible = wrapper.textContent ?? '';
      if (!this.fragment.block && visible && this.fragment.source.includes(visible)) {
        const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY);
        const legacy = !caret && document.caretRangeFromPoint?.(event.clientX, event.clientY);
        const node = caret ? caret.offsetNode : legacy ? legacy.startContainer : null;
        const offset = caret ? caret.offset : legacy ? legacy.startOffset : 0;
        if (node && wrapper.contains(node)) {
          const range = document.createRange();
          range.selectNodeContents(wrapper);
          range.setEnd(node, offset);
          anchor += this.fragment.source.indexOf(visible) + range.toString().length;
        }
      }
      event.preventDefault();
      // Focus first so the selection reveals the range within a single frame.
      view.focus();
      view.dispatch({
        selection: { anchor },
        effects: focusChanged.of(true),
        scrollIntoView: true,
      });
    };
    wrapper.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || view.state.readOnly) return;
      if (event.pointerType === 'touch') {
        touchStart = { x: event.clientX, y: event.clientY };
      } else reveal(event);
    });
    wrapper.addEventListener('pointerup', (event) => {
      if (
        event.pointerType === 'touch' &&
        touchStart &&
        Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) < 8
      )
        reveal(event);
      touchStart = undefined;
    });
    return wrapper;
  }
}

const focusChanged = StateEffect.define<boolean>();

function decorations(state: EditorState, fragments: Fragment[], focused: boolean): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (const fragment of fragments) {
    const active =
      focused &&
      !state.readOnly &&
      state.selection.ranges.some(({ from, to }) => from <= fragment.to && to >= fragment.from);
    if (active) {
      // Raw delimiters remain understated, with the normal text editable.
      ranges.push(
        Decoration.mark({ class: 'live-bbcode-source' }).range(fragment.from, fragment.to),
      );
    } else {
      ranges.push(
        Decoration.replace({
          widget: new PreviewWidget(fragment),
          block: fragment.block,
          inclusive: fragment.block,
        }).range(fragment.from, fragment.to),
      );
    }
  }
  return Decoration.set(ranges, true);
}

export function liveDescription(): Extension {
  const field = StateField.define<{
    fragments: Fragment[];
    focused: boolean;
    decorations: DecorationSet;
  }>({
    create(state) {
      const fragments = parseFragments(state.doc.toString());
      return { fragments, focused: false, decorations: decorations(state, fragments, false) };
    },
    update(previous, transaction) {
      const focus = transaction.effects.find((effect) => effect.is(focusChanged));
      if (!transaction.docChanged && !transaction.selection && !focus) return previous;
      const focused = focus ? (focus.value as boolean) : previous.focused;
      const fragments = transaction.docChanged
        ? parseFragments(transaction.state.doc.toString())
        : previous.fragments;
      return {
        fragments,
        focused,
        decorations: decorations(transaction.state, fragments, focused),
      };
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
  });
  return [field, EditorView.focusChangeEffect.of((_state, focusing) => focusChanged.of(focusing))];
}
