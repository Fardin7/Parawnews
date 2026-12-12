// Custom TipTap nodes: document shape, Key points box, Sources box, figure (image + caption + credit).
import { Node, Extension, mergeAttributes, Plugin, PluginKey, TextSelection } from '../../vendor/editor-vendor.js';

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

/** Image from the media library with alt text, caption and credit (all required in the library). */
export const Figure = Node.create({
  name: 'figure', group: 'block', atom: true, draggable: true, selectable: true,
  addAttributes() {
    return {
      mediaId: { default: null, parseHTML: (el) => el.getAttribute('data-media-id'), renderHTML: (a) => ({ 'data-media-id': a.mediaId }) },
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
    return { insertFigure: (attrs) => ({ commands }) => commands.insertContent({ type: this.name, attrs }) };
  },
});
