// Lazy-loaded article editor (TipTap). Imported only on the editor route, so the ~140 KB (gzip) vendor
// bundle never loads on other screens.
import { Editor, StarterKit, Placeholder } from '../../vendor/editor-vendor.js';
import { ArticleDoc, TranslationDoc, KeyPoints, KeyPoint, Sources, SourceItem, Figure, CaretGuard } from './nodes.js';
import { cleanPastedHtml } from './paste.js';
import { sanitizeHtml } from './sanitize.js';
import { buildEditorHtml, extractFromJSON, SAFE_URL } from './doc-model.js';

export { sanitizeHtml, cleanPastedHtml, buildEditorHtml, extractFromJSON };

/**
 * @param el        container element
 * @param opts.lang content language ('fa' -> RTL); opts.labels: placeholder + box labels
 * @param opts.content {keyPoints, bodyHtml, sources}
 * @param opts.withSources false for English/German versions (no Sources box in the text)
 */
export function createArticleEditor(el, { lang = 'fa', labels, content, editable = true, withSources = true, onChange, onSelection }) {
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const editor = new Editor({
    injectCSS: false, // strict CSP (style-src self): the base styles live in css/05-editor.css
    element: el,
    editable,
    textDirection: dir, // every block carries dir; a paragraph can be switched to LTR (or back) on its own
    extensions: [
      withSources ? ArticleDoc : TranslationDoc, CaretGuard,
      StarterKit.configure({
        document: false, heading: { levels: [2, 3] }, code: false, codeBlock: false, horizontalRule: false,
        strike: false, underline: false,
        link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https',
          HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null },
          isAllowedUri: (url) => SAFE_URL.test(url) },
      }),
      KeyPoints.configure({ label: labels.keyPoints }),
      KeyPoint,
      ...(withSources ? [Sources.configure({ label: labels.sources }), SourceItem] : []),
      Figure.configure({ sizeLabel: labels.imgSize || ((n) => `${n}%`) }),
      Placeholder.configure({
        includeChildren: true, showOnlyCurrent: false,
        placeholder: ({ node, pos, editor: ed }) => {
          if (node.type.name === 'keyPoint') {
            const i = ed.state.doc.resolve(pos).index();
            return labels.keyPointN.replace('{n}', (labels.num || String)(i + 1));
          }
          if (node.type.name === 'sourceItem') return labels.sourcePlaceholder;
          if (node.type.name === 'paragraph') return labels.bodyPlaceholder;
          return '';
        },
      }),
    ],
    content: buildEditorHtml({ ...content, bodyHtml: sanitizeHtml(content.bodyHtml || '') }, { withSources }),
    editorProps: {
      attributes: { class: 'ed-body', lang, dir, role: 'textbox', 'aria-multiline': 'true', 'aria-label': labels.bodyLabel, spellcheck: 'true' },
      transformPastedHTML: (html) => cleanPastedHtml(html),
    },
    onUpdate: () => onChange?.(),
    onSelectionUpdate: () => onSelection?.(),
    onTransaction: () => onSelection?.(),
  });

  return {
    editor,
    /** Structured fields + sanitised body HTML for the API. */
    read() {
      const { keyPoints, sources, bodyText } = extractFromJSON(editor.getJSON());
      const html = editor.getHTML();
      const tmp = new DOMParser().parseFromString(html, 'text/html');
      tmp.querySelectorAll('[data-node="key-points"], [data-node="sources"]').forEach((n) => n.remove());
      return { keyPoints, sources, bodyHtml: sanitizeHtml(tmp.body.innerHTML), bodyText };
    },
    load(next) { editor.commands.setContent(buildEditorHtml({ ...next, bodyHtml: sanitizeHtml(next.bodyHtml || '') }, { withSources }), { emitUpdate: false }); },
    destroy() { editor.destroy(); },
  };
}
