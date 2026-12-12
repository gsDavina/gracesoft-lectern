import { renderInline } from '../model/inline.js';
import type { NavEntry } from '../model/nav.js';
import type { Block, Deck, Slide } from '../model/types.js';

/** Create an element with optional class and data attributes. Never touches innerHTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string | undefined> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue;
    if (k === 'class') el.className = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) el.append(typeof c === 'string' ? doc.createTextNode(c) : c);
  return el;
}

function inline(doc: Document, text: string): DocumentFragment {
  return renderInline(text, doc);
}

function paragraphs(doc: Document, text: string): HTMLElement[] {
  return text
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p) => h(doc, 'p', {}, [inline(doc, p)]));
}

export function renderBlock(doc: Document, block: Block): HTMLElement {
  const common = (el: HTMLElement): HTMLElement => {
    el.setAttribute('data-gs-block', block.type);
    if (block.id) el.id = block.id;
    if (block.fragment) el.setAttribute('data-gs-fragment', '');
    return el;
  };
  switch (block.type) {
    case 'heading':
      return common(h(doc, `h${block.level}` as 'h2', {}, [inline(doc, block.text)]));
    case 'text':
      return common(h(doc, 'div', {}, paragraphs(doc, block.text)));
    case 'list': {
      const list = h(doc, block.ordered ? 'ol' : 'ul');
      for (const item of block.items) {
        const li = h(doc, 'li', {}, [inline(doc, item)]);
        if (block.fragments) li.setAttribute('data-gs-fragment', '');
        list.append(li);
      }
      return common(list);
    }
    case 'code': {
      const code = h(doc, 'code', { 'data-gs-lang': block.lang });
      code.textContent = block.code;
      return common(h(doc, 'pre', { 'data-gs-lang': block.lang, tabindex: '0' }, [code]));
    }
    case 'image': {
      const img = h(doc, 'img', {
        // Before `src`: WebKit starts fetching as soon as `src` is set.
        loading: 'lazy',
        src: block.src,
        alt: block.alt,
        decoding: 'async',
        'data-gs-fit': block.fit,
      });
      const fig = h(doc, 'figure', {}, [img]);
      if (block.caption) fig.append(h(doc, 'figcaption', {}, [inline(doc, block.caption)]));
      return common(fig);
    }
    case 'quote': {
      const bq = h(doc, 'blockquote', {}, paragraphs(doc, block.text));
      const fig = h(doc, 'figure', {}, [bq]);
      if (block.cite) fig.append(h(doc, 'figcaption', {}, [inline(doc, block.cite)]));
      return common(fig);
    }
    case 'columns': {
      const wrap = h(doc, 'div', { 'data-gs-columns': String(block.columns.length) });
      for (const col of block.columns) {
        wrap.append(
          h(
            doc,
            'div',
            { 'data-gs-column': '' },
            col.map((b) => renderBlock(doc, b)),
          ),
        );
      }
      return common(wrap);
    }
  }
}

export function renderSlide(doc: Document, slide: Slide): HTMLElement {
  const section = h(doc, 'section', {
    class: 'gs-slide',
    'data-gs-slide-layout': slide.layout,
    id: slide.id,
  });
  const content = h(doc, 'div', { class: 'gs-slide-content' });
  for (const b of slide.blocks) content.append(renderBlock(doc, b));
  section.append(content);
  return section;
}

export function renderNotes(doc: Document, notes: string | undefined): HTMLElement {
  return h(
    doc,
    'aside',
    { class: 'gs-notes', 'data-gs-notes': '' },
    notes ? paragraphs(doc, notes) : [],
  );
}

/** One page per navigation entry: slide, notes (print/presenter) and page number (print). */
export function renderPage(doc: Document, entry: NavEntry, deck: Deck): HTMLElement {
  const page = h(doc, 'div', {
    class: 'gs-page',
    'data-gs-nav': entry.label,
    'data-gs-h': String(entry.h),
    'data-gs-v': String(entry.v),
    'data-gs-has-children': entry.v === 0 && entry.slide.children.length ? '' : undefined,
  });
  const slide = renderSlide(doc, entry.slide);
  slide.setAttribute('aria-roledescription', 'slide');
  page.append(slide);
  if (deck.features.print.notes !== 'none') page.append(renderNotes(doc, entry.slide.notes));
  page.append(h(doc, 'div', { class: 'gs-page-number', 'aria-hidden': 'true' }, [entry.label]));
  return page;
}
