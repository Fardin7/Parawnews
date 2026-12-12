// Custom TipTap nodes: document shape, Key points box, Sources box, figure (image + caption + credit).
import { Node, Extension, mergeAttributes, Plugin, PluginKey, TextSelection } from '../../vendor/editor-vendor.js';
import { normWidth, dragWidth } from '../domain/figure.js';

/**
 * Keeps the caret inside a line of the Key points / Sources boxes. Chromium can place the DOM caret between
 * the lines (e.g. End in an empty RTL line); typing there would be dropped because the box itself holds no text.
 */
export const CaretGuard = Extension.create({
  name: 'caretGuard',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('caretGuard'),
      appendTransaction(_trs, _old, state) {
        const sel = state.selection;
        if (!(sel instanceof TextSelection) || !sel.empty) return null;
        if (!['keyPoints', 'sources'].includes(sel.$from.parent.type.name)) return null;
        const fixed = TextSelection.near(sel.$from, -1);
        return fixed.eq(sel) ? null : state.tr.setSelection(fixed);
      },
    })];
  },
});

/** keyPoints first, then the body, then sources: enforced by the schema, so neither box can be deleted. */
export const ArticleDoc = Node.create({ name: 'doc', topNode: true, content: 'keyPoints block+ sources' });
/** English / German version: key points + body. Sources belong to the article; their labels are translated in the side form. */
export const TranslationDoc = Node.create({ name: 'doc', topNode: true, content: 'keyPoints block+' });

export const KeyPoints = Node.create({
  name: 'keyPoints',
  content: 'keyPoint keyPoint keyPoint', // exactly three lines (journalist-written, required before review)
  defining: true, isolating: true, selectable: false, draggable: false,
  addOptions() { return { label: 'Key points' }; },
  parseHTML() { return [{ tag: 'aside[data-node="key-points"]' }]; },
  renderHTML({ HTMLAttributes }) {
    return ['aside', mergeAttributes(HTMLAttributes, { 'data-node': 'key-points', class: 'ed-kp', 'data-label': this.options.label }), 0];
  },
});

function jumpOut(editor, typeName) {
  const { $from } = editor.state.selection;
  if ($from.parent.type.name !== typeName) return false;
  const box = $from.node($from.depth - 1);
  const index = $from.index($from.depth - 1);
  const target = index < box.childCount - 1 ? $from.after() + 1 : $from.after($from.depth - 1) + 1;
  return editor.chain().setTextSelection(Math.min(target, editor.state.doc.content.size)).scrollIntoView().run();
}

export const KeyPoint = Node.create({
  name: 'keyPoint', content: 'text*', marks: '', defining: true,
  parseHTML() { return [{ tag: 'p', context: 'keyPoints/', priority: 60 }]; },
  renderHTML({ HTMLAttributes }) { return ['p', mergeAttributes(HTMLAttributes, { class: 'ed-kp__item' }), 0]; },
  addKeyboardShortcuts() {
    return { Enter: ({ editor }) => jumpOut(editor, 'keyPoint') }; // Enter moves to the next line, never adds a 4th
  },
});

export const Sources = Node.create({
  name: 'sources', content: 'sourceItem+', defining: true, isolating: true, selectable: false, draggable: false,
  addOptions() { return { label: 'Sources' }; },
  parseHTML() { return [{ tag: 'section[data-node="sources"]' }]; },
  renderHTML({ HTMLAttributes }) {
    return ['section', mergeAttributes(HTMLAttributes, { 'data-node': 'sources', class: 'ed-src', 'data-label': this.options.label }), 0];
  },
});

export const SourceItem = Node.create({
  name: 'sourceItem', content: 'text*', marks: 'link',
  parseHTML() { return [{ tag: 'p', context: 'sources/', priority: 60 }]; },
  renderHTML({ HTMLAttributes }) { return ['p', mergeAttributes(HTMLAttributes, { class: 'ed-src__item' }), 0]; },
});

/**
 * Image from the media library with alt text, caption and credit (all required in the library).
 * Resizable: drag the corner handle (5 % steps, centred) or use the toolbar size buttons when the image is selected.
 * The width is stored as data-width on <figure> (no inline style: strict CSP) and the public site uses the same
 * attribute (CSS attribute selectors), so the published page shows the size chosen here (full width on phones).
 */
export const Figure = Node.create({
  name: 'figure', group: 'block', atom: true, draggable: true, selectable: true,
  addOptions() { return { sizeLabel: (n) => `${n}%`, onResize: null }; },
  addAttributes() {
    return {
      mediaId: { default: null, parseHTML: (el) => el.getAttribute('data-media-id'), renderHTML: (a) => ({ 'data-media-id': a.mediaId }) },
      width: { default: 100, parseHTML: (el) => normWidth(el.getAttribute('data-width') || 100), renderHTML: (a) => (normWidth(a.width) < 100 ? { 'data-width': String(normWidth(a.width)) } : {}) },
      src: { default: '', parseHTML: (el) => el.querySelector('img')?.getAttribute('src') || '', renderHTML: () => ({}) },
      alt: { default: '', parseHTML: (el) => el.querySelector('img')?.getAttribute('alt') || '', renderHTML: () => ({}) },
      caption: { default: '', parseHTML: (el) => { const fc = el.querySelector('figcaption'); if (!fc) return ''; const c = fc.cloneNode(true); c.querySelector('[data-node="credit"]')?.remove(); return c.textContent.trim(); }, renderHTML: () => ({}) },
      credit: { default: '', parseHTML: (el) => el.querySelector('[data-node="credit"]')?.textContent.trim() || '', renderHTML: () => ({}) },
    };
  },
  parseHTML() { return [{ tag: 'figure[data-media-id]' }]; },
  renderHTML({ node, HTMLAttributes }) {
    const { src, alt, caption, credit, mediaId } = node.attrs;
    return ['figure', mergeAttributes(HTMLAttributes, { class: 'ed-figure' }),
      ['img', { src, alt, 'data-media-id': mediaId }],
      ['figcaption', {}, caption, ['span', { 'data-node': 'credit' }, credit]]];
  },
  addCommands() {
    return {
      insertFigure: (attrs) => ({ commands }) => commands.insertContent({ type: this.name, attrs }),
      /** Width of the selected image (NodeSelection). Returns false when no image is selected. */
      setFigureWidth: (w) => ({ state, tr, dispatch }) => {
        const n = state.selection.node;
        if (!n || n.type.name !== this.name) return false;
        if (dispatch) tr.setNodeAttribute(state.selection.from, 'width', normWidth(w));
        return true;
      },
    };
  },
  addNodeView() {
    const opts = this.options;
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('figure');
      dom.className = 'ed-figure';
      const img = document.createElement('img');
      const cap = document.createElement('figcaption');
      const capText = document.createTextNode('');
      const credit = document.createElement('span');
      credit.dataset.node = 'credit';
      cap.append(capText, credit);
      const size = document.createElement('span'); // live size while selected / dragging (the toolbar announces it)
      size.className = 'ed-figure__size';
      size.setAttribute('aria-hidden', 'true');
      size.contentEditable = 'false';
      const handle = document.createElement('span');
      handle.className = 'ed-figure__handle';
      handle.setAttribute('aria-hidden', 'true'); // keyboard users: toolbar "smaller / larger / full width"
      handle.contentEditable = 'false';
      handle.draggable = false;
      dom.append(img, cap, size);
      if (editor.isEditable) dom.append(handle);
      const show = (w) => {
        if (w < 100) dom.setAttribute('data-width', String(w)); else dom.removeAttribute('data-width');
        size.textContent = opts.sizeLabel(w);
      };
      const paint = (n) => {
        dom.setAttribute('data-media-id', n.attrs.mediaId || '');
        img.setAttribute('src', n.attrs.src); img.setAttribute('alt', n.attrs.alt); img.setAttribute('data-media-id', n.attrs.mediaId || '');
        capText.textContent = n.attrs.caption; credit.textContent = n.attrs.credit;
        show(normWidth(n.attrs.width));
      };
      paint(node);

      // Drag: the figure is centred, so width = 2 x distance from its centre (works the same in RTL and LTR).
      let drag = null;
      handle.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable) return;
        e.preventDefault(); e.stopPropagation();
        const r = dom.getBoundingClientRect();
        const col = dom.parentElement.getBoundingClientRect();
        const cs = getComputedStyle(dom.parentElement);
        const avail = col.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        drag = { id: e.pointerId, center: r.left + r.width / 2, avail, w: normWidth(node.attrs.width) };
        handle.setPointerCapture(e.pointerId);
        dom.classList.add('is-resizing');
      });
      handle.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        drag.w = dragWidth(e.clientX, drag.center, drag.avail);
        show(drag.w);
      });
      const end = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const w = drag.w; drag = null;
        dom.classList.remove('is-resizing');
        const pos = getPos();
        if (typeof pos !== 'number') return;
        editor.chain().focus().setNodeSelection(pos).setFigureWidth(w).run();
        opts.onResize?.(w);
      };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
      handle.addEventListener('dragstart', (e) => e.preventDefault());

      return {
        dom,
        update(n) { if (n.type !== node.type) return false; node = n; paint(n); return true; },
        stopEvent: (e) => e.target === handle,      // the editor must not start a node drag from the handle
        ignoreMutation: () => true,                 // atom: our own DOM updates are not content changes
      };
    };
  },
});
