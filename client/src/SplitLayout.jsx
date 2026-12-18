import { Children, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readLocal, saveLocal } from './api';
import { useI18n } from './i18n';

const MIN_PANE = 320;
const DIVIDER = 8;
const STORAGE_KEY = 'html-viewer-split-v1';

export default function SplitLayout({ children }) {
  const { t } = useI18n();
  const container = useRef(null);
  const dragging = useRef(false);
  const ratioRef = useRef(0.5);
  const [ratio, setRatio] = useState(() => {
    const saved = readLocal(STORAGE_KEY, 0.5);
    return typeof saved === 'number' && Number.isFinite(saved) && saved > 0 && saved < 1 ? saved : 0.5;
  });
  const [width, setWidth] = useState(0);
  const [isDragging, setDragging] = useState(false);
  const available = Math.max(0, width - DIVIDER);
  const maximum = Math.max(MIN_PANE, available - MIN_PANE);
  const codeWidth = Math.max(MIN_PANE, Math.min(maximum, available * ratio));
  const panes = Children.toArray(children);

  useLayoutEffect(() => {
    const element = container.current;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('resizing-split', isDragging);
    return () => document.documentElement.classList.remove('resizing-split');
  }, [isDragging]);

  function updateWidth(next, persist = false) {
    const space = container.current.clientWidth - DIVIDER;
    if (space < MIN_PANE * 2) return;
    const value = Math.max(MIN_PANE, Math.min(space - MIN_PANE, next)) / space;
    ratioRef.current = value;
    setRatio(value);
    if (persist) saveLocal(STORAGE_KEY, value);
  }
  function stopDragging() {
    if (!dragging.current) return;
    dragging.current = false;
    setDragging(false);
    saveLocal(STORAGE_KEY, ratioRef.current);
  }
  function onKeyDown(event) {
    const step = event.shiftKey ? 48 : 16;
    const targets = { ArrowLeft: codeWidth - step, ArrowRight: codeWidth + step, Home: MIN_PANE, End: maximum, Enter: available / 2 };
    if (!(event.key in targets)) return;
    event.preventDefault();
    updateWidth(targets[event.key], true);
  }
  return <main ref={container} className={'editor-layout split-layout' + (isDragging ? ' is-resizing' : '')} style={width ? { '--split-code-width': codeWidth + 'px' } : undefined}>
    {panes[0]}
    <div className="workspace-splitter" role="separator" tabIndex={0} aria-label={t('Resize code and preview')} aria-orientation="vertical" aria-controls="html-code-pane html-preview-pane" aria-valuemin={MIN_PANE} aria-valuemax={Math.round(maximum)} aria-valuenow={Math.round(codeWidth)} title={t('Drag to resize. Double-click to reset.')} onKeyDown={onKeyDown} onDoubleClick={() => updateWidth(available / 2, true)} onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      ratioRef.current = ratio;
      dragging.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={event => {
      if (dragging.current) updateWidth(event.clientX - container.current.getBoundingClientRect().left - DIVIDER / 2);
    }} onPointerUp={event => {
      stopDragging();
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }} onPointerCancel={stopDragging} onLostPointerCapture={stopDragging} />
    {panes[1]}
  </main>;
}
