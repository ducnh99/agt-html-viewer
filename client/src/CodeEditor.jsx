import { useCallback, useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { EditorState } from '@codemirror/state';
import { htmlLimitError } from '../../shared/limits.js';
import { useI18n, vietnamese } from './i18n';
import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const vscodeTheme = EditorView.theme({
  '&': { color: '#d4d4d4', backgroundColor: '#1e1e1e', height: '100%' },
  '.cm-content': { caretColor: '#aeafad', padding: '10px 0' },
  '.cm-scroller': { fontFamily: 'Consolas, "Cascadia Code", "Courier New", monospace', fontSize: '13px', lineHeight: '22px', overflow: 'auto' },
  '.cm-line': { padding: '0 12px 0 6px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#aeafad' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#264f78 !important' },
  '.cm-gutters': { backgroundColor: '#1e1e1e', color: '#858585', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '44px', padding: '0 10px 0 14px' },
  '.cm-foldGutter .cm-gutterElement': { padding: '0 5px' },
  '.cm-activeLineGutter': { backgroundColor: '#1e1e1e', color: '#c6c6c6' },
  '.cm-activeLine': { backgroundColor: '#ffffff06', outline: '1px solid #282828' },
  '.cm-selectionMatch': { backgroundColor: '#add6ff26', outline: '1px solid #88888840' },
  '.cm-matchingBracket': { backgroundColor: '#0064001a', outline: '1px solid #88888880' },
  '.cm-searchMatch': { backgroundColor: '#515c6a' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: '#613315' },
  '.cm-tooltip': { backgroundColor: '#252526', color: '#cccccc', border: '1px solid #454545' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: '#04395e', color: '#ffffff' },
  '.cm-panels': { backgroundColor: '#252526', color: '#cccccc' },
  '.cm-textfield': { backgroundColor: '#3c3c3c', color: '#cccccc', border: '1px solid #555555' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: '#3c3c3c', color: '#cccccc', border: '1px solid #555555' },
  '.cm-placeholder': { color: '#858585' },
  '&.cm-focused': { outline: 'none' },
}, { dark: true });

const vscodeHighlight = HighlightStyle.define([
  { tag: tags.comment, color: '#6a9955' },
  { tag: [tags.tagName, tags.typeName], color: '#569cd6' },
  { tag: tags.attributeName, color: '#9cdcfe' },
  { tag: [tags.string, tags.attributeValue], color: '#ce9178' },
  { tag: [tags.angleBracket, tags.punctuation], color: '#808080' },
  { tag: [tags.keyword, tags.modifier], color: '#c586c0' },
  { tag: [tags.number, tags.bool, tags.null], color: '#b5cea8' },
  { tag: tags.propertyName, color: '#9cdcfe' },
  { tag: tags.variableName, color: '#9cdcfe' },
  { tag: tags.function(tags.variableName), color: '#dcdcaa' },
  { tag: tags.operator, color: '#d4d4d4' },
  { tag: tags.className, color: '#d7ba7d' },
  { tag: tags.meta, color: '#569cd6' },
]);

const extensions = [
  html(),
  syntaxHighlighting(vscodeHighlight),
];

export default function CodeEditor({ value, onChange, onCursorChange, onLimitExceeded }) {
  const { t, language } = useI18n();
  const localizedExtensions = useMemo(() => [
    ...extensions,
    EditorState.transactionFilter.of(transaction => {
      if (!transaction.docChanged) return transaction;
      const message = htmlLimitError(transaction.newDoc.toString());
      // Existing oversized drafts can be shortened, but cannot grow further.
      if (message && transaction.newDoc.length >= transaction.startState.doc.length) {
        queueMicrotask(() => onLimitExceeded(message));
        return [];
      }
      return transaction;
    }),
    EditorView.contentAttributes.of({ 'aria-label': t('HTML content') }),
    EditorState.phrases.of(language === 'vi' ? vietnamese : {}),
  ], [language, t, onLimitExceeded]);
  const onUpdate = useCallback(update => {
    if (!update.selectionSet && !update.docChanged) return;
    const position = update.state.selection.main.head;
    const line = update.state.doc.lineAt(position);
    onCursorChange({ line: line.number, column: position - line.from + 1 });
  }, [onCursorChange]);

  return <CodeMirror
    value={value}
    height="100%"
    style={{ height: '100%' }}
    extensions={localizedExtensions}
    onChange={onChange}
    onUpdate={onUpdate}
    theme={vscodeTheme}
    placeholder={t('Paste HTML here…')}
    basicSetup={{ foldGutter: true, autocompletion: true, highlightActiveLine: true, tabSize: 2 }}
  />;
}
