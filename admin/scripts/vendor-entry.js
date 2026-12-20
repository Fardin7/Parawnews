// Entry for the vendored editor bundle (built by scripts/bundle-vendor.mjs, output committed).
// Only open-source, MIT/Apache/MPL code: TipTap core + free extensions, ProseMirror (via @tiptap/pm), DOMPurify.
export { Editor, Node, Mark, Extension, mergeAttributes } from '@tiptap/core';
export { default as StarterKit } from '@tiptap/starter-kit';
export { default as Placeholder } from '@tiptap/extension-placeholder';
export { default as DOMPurify } from 'dompurify';
export { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
