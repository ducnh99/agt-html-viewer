import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, Check, Clock3, Code2, Copy, Eye, EyeOff, FileCode2, Link2, LoaderCircle, LockKeyhole, Maximize2, Monitor, Plus, RotateCcw, Smartphone, Tablet, Upload, X } from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher';
import SplitLayout from './SplitLayout';
import { MAX_HTML_BYTES as MAX_BYTES, MAX_HTML_CHARACTERS, MIN_SHARE_PASSWORD_LENGTH, countCharacters, htmlLimitError } from '../../shared/limits.js';
import { useI18n } from './i18n';
import { LEGACY_SAMPLE_HTML, PREVIOUS_SAMPLE_HTML, SAMPLE_HTML, SAMPLE_TITLE } from './sample';
import { api, formatDate, readLocal, safeDocument, saveLocal } from './api';
const CodeEditor = lazy(() => import('./CodeEditor.jsx'));
const DRAFT_KEY = 'html-drop-draft-v1';
function PoweredBy() {
  return <span className="powered-by">Powered by <a className="agentic-link" href="https://agentic.vn" target="_blank" rel="noopener noreferrer"><img src="/brand/agentic-symbol.png" width="16" height="16" alt="" />Agentic</a></span>;
}
function Logo() {
  const { t } = useI18n();
  return <div className="brand" title="HTML Viewer"><a className="product-home" href="/" aria-label={t('HTML Viewer — Home')}><Code2 size={20} /><span>HTML Viewer</span></a></div>;
}
function Modal({
  title,
  children,
  onClose,
  className = ''
}) {
  const {
    t
  } = useI18n();
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className={`modal ${className}`} ref={ref} onCancel={event => {
    event.preventDefault();
    onClose();
  }} onClick={event => {
    if (event.target !== ref.current) return;
    const bounds = ref.current.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }} aria-labelledby="modal-title">
    <div className="modal-head"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label={t("Close")}><X size={20} /></button></div>
    {children}
  </dialog>;
}
function PasswordInput({ id, value, onChange, ...props }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const label = t(visible ? 'Hide password' : 'Show password');
  return <div className="password-input-wrap">
    <input {...props} id={id} type={visible ? 'text' : 'password'} value={value} onChange={onChange} />
    <button className="icon-button password-visibility" type="button" aria-label={label} title={label} aria-pressed={visible} aria-controls={id} onClick={() => setVisible(current => !current)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
  </div>;
}

function ShareModal({ preview, onClose }) {
  const { t, language } = useI18n();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const link = window.location.origin + (preview.editorPath || '/e/' + preview.slug);
  const linkRef = useRef(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    setCopyError('');
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch {
      linkRef.current?.select();
      setCopyError('The link is selected. Press Ctrl+C or touch and hold to copy.');
    }
  }
  return <Modal title={t('Your link is ready!')} onClose={onClose} className="share-modal">
    <div className="share-details"><FileCode2 size={22} /><div><strong>{preview.title}</strong><span><Clock3 size={13} />{t('Expires at')} {formatDate(preview.expiresAt, language)}<LockKeyhole size={13} /></span></div></div>
    <div className="link-copy"><input ref={linkRef} aria-label={t('Share link')} value={link} readOnly onFocus={event => event.target.select()} /><button className="button primary" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t('Copied') : t('Copy')}</button></div>
    {copyError && <p className="field-hint" role="status">{t(copyError)}</p>}
  </Modal>;
}

function PreviewFrame({
  source,
  device,
  frameKey = 0,
  scriptsEnabled = false,
  className = ''
}) {
  const {
    t
  } = useI18n();
  const srcDoc = useMemo(() => safeDocument(source, scriptsEnabled), [source, scriptsEnabled]);
  return <div className={`preview-canvas ${device} ${className}`}><div className="device-frame"><iframe key={frameKey} title={t("HTML preview")} sandbox={scriptsEnabled ? 'allow-scripts' : ''} allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; payment 'none'; usb 'none'" referrerPolicy="no-referrer" srcDoc={srcDoc} /></div></div>;
}
function Editor({ initialDocument = null, draftKey = DRAFT_KEY }) {
  const { t, language } = useI18n();
  const [draft] = useState(() => readLocal(draftKey, null));
  const legacySample = !initialDocument && (draft?.code === LEGACY_SAMPLE_HTML || draft?.code === PREVIOUS_SAMPLE_HTML);
  const [code, setCode] = useState(typeof draft?.code === 'string' && !legacySample ? draft.code : initialDocument?.html ?? SAMPLE_HTML);
  const [title, setTitle] = useState(typeof draft?.title === 'string' && !(legacySample && draft.title === 'Một chút bình yên') ? draft.title : initialDocument?.title ?? SAMPLE_TITLE);
  const [source, setSource] = useState(htmlLimitError(code) ? '' : code);
  const [scriptsEnabled, setScriptsEnabled] = useState(false);
  const [auto, setAuto] = useState(true);
  const [device, setDevice] = useState('desktop');
  const [mobileTab, setMobileTab] = useState('code');
  const [password, setPassword] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [share, setShare] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [frameKey, setFrameKey] = useState(0);
  const [confirmAction, setConfirmAction] = useState(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [cursor, setCursor] = useState({
    line: 1,
    column: 1
  });
  const fileInput = useRef(null);
  const bytes = useMemo(() => new TextEncoder().encode(code).length, [code]);
  const characters = useMemo(() => countCharacters(code), [code]);
  const sizeError = characters > MAX_HTML_CHARACTERS ? 'HTML exceeds the limit of 500,000 characters.' : bytes > MAX_BYTES ? 'HTML is too large. The limit is 1 MB.' : null;
  useEffect(() => {
    if (!auto || sizeError) return;
    const timer = setTimeout(() => setSource(code), 550);
    return () => clearTimeout(timer);
  }, [code, auto, sizeError]);
  useEffect(() => {
    if (sizeError) return;
    const timer = setTimeout(() => !saveLocal(draftKey, { code, title }) && setNotice('Unable to save the draft; download the file'), 700);
    return () => clearTimeout(timer);
  }, [code, title, draftKey, sizeError]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const onCodeChange = useCallback(value => {
    setCode(value);
    setError('');
  }, []);
  const onLimitExceeded = useCallback(message => setNotice(message), []);
  const onCursorChange = useCallback(value => setCursor(value), []);
  function closeCreate() {
    if (saving) return;
    setCreateOpen(false);
    setPassword('');
    setError('');
  }
  async function createLink(event) {
    event.preventDefault();
    if (saving) return;
    if (!code.trim()) {
      setError(t("Enter HTML before creating a link."));
      return;
    }
    if (sizeError) {
      setError(t(sizeError));
      return;
    }
    if (countCharacters(password) < MIN_SHARE_PASSWORD_LENGTH || !password.trim()) {
      setError(t("Use a password with at least 6 characters."));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const preview = await api('/previews', {
        method: 'POST',
        body: JSON.stringify({
          html: code,
          password
        })
      });
      setCreateOpen(false);
      setShare(preview);
      setPassword('');
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? t("Unable to connect to the API. Check that the backend is running.") : err.message);
    } finally {
      setSaving(false);
    }
  }
  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setNotice(t("The file is too large. The limit is 1 MB."));
      return;
    }
    try {
      const value = await file.text();
      const limitError = htmlLimitError(value);
      if (limitError) { setNotice(limitError); return; }
      setConfirmAction({
        title: t("Open HTML file?"),
        text: t("This file will replace your current draft."),
        action: () => {
          setCode(value);
          setSource(value);
          setTitle(file.name.replace(/\.html?$/i, '').slice(0, 100));
          setError('');
        }
      });
    } catch {
      setNotice(t("Unable to read the file. Please try again."));
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([code], {
      type: 'text/html;charset=utf-8'
    }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = (title.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 80) || 'index') + '.html';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(t("HTML file downloaded."));
  }
  function reset() {
    setConfirmAction({
      title: t('Create a new draft?'),
      text: t('Your current draft will be replaced. You can download it before continuing.'),
      action: () => {
        setCode(''); setSource(''); setTitle(''); setPassword(''); setError('');
      },
    });
  }
  return <div className="editor-app">
    <header className="app-header">
      <div className="app-identity"><Logo /></div>
      <div className="mobile-tabs" role="group" aria-label={t("Switch workspace pane")}>
        <button aria-pressed={mobileTab === 'code'} onClick={() => setMobileTab('code')}>HTML</button>
        <button aria-pressed={mobileTab === 'preview'} onClick={() => setMobileTab('preview')}>{t("Preview")}</button>
      </div>
      <div className="header-actions"><LanguageSwitcher /><button className="button primary header-create" onClick={() => {
        setError('');
        setCreateOpen(true);
      }}>
        <Link2 size={16} /><span>{t("Create link")}</span>
      </button></div>
    </header>

    <SplitLayout>
      <section id="html-code-pane" className={'editor-pane ' + (mobileTab !== 'code' ? 'mobile-hidden' : '')} aria-label={t("HTML editor")}>
        <div className="pane-tabs">
          <h1 className="file-tab"><Code2 size={16} /><span>index.html</span></h1>
          <div className="pane-actions">
            <button className="icon-button" onClick={() => fileInput.current?.click()} aria-label={t("Open HTML file")} title={t("Open HTML file")}><Upload size={15} /></button>
            <button className="icon-button" onClick={download} aria-label={t("Download HTML file")} title={t("Download HTML file")}><ArrowDownToLine size={15} /></button>
            <button className="icon-button" onClick={reset} aria-label={t("New draft")} title={t("New draft")}><Plus size={17} /></button>
          </div>
        </div>
        <div className="breadcrumbs"><span>HTML</span><span className="breadcrumb-chevron">›</span><Code2 size={13} /><span>index.html</span></div>
        <input ref={fileInput} type="file" accept=".html,.htm,text/html" hidden onChange={importFile} />
        <div className="code-container">
          <Suspense fallback={<div className="editor-loading"><LoaderCircle size={19} className="spin" /></div>}>
            <CodeEditor value={code} onChange={onCodeChange} onCursorChange={onCursorChange} onLimitExceeded={onLimitExceeded} />
          </Suspense>
        </div>
        <div className="editor-status">
          <div><span>{t('Cursor position', {
                line: cursor.line,
                column: cursor.column
              })}</span><span className="status-extra">{t("Spaces: 2")}</span><span className="status-extra">UTF-8</span><span>HTML</span><span className={sizeError ? 'error-text' : ''} title={t('Characters')}>{characters.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US')} / 500k</span><span className={bytes > MAX_BYTES ? 'error-text' : ''}>{(bytes / 1024).toFixed(1)} KB</span></div>
        </div>
      </section>

      <section id="html-preview-pane" className={'preview-pane ' + (mobileTab !== 'preview' ? 'mobile-hidden' : '')} aria-label={t("Preview")}>
        <div className="pane-tabs">
          <h2 className="preview-tab"><Monitor size={15} />{t("Preview")}</h2>
          <button className="icon-button" onClick={() => setFullscreen(true)} aria-label={t("Fullscreen preview")} title={t("Fullscreen")}><Maximize2 size={15} /></button>
        </div>
        <div className="preview-toolbar">
          <div className="device-switch" role="group" aria-label={t("Preview size")}>
            {[[Monitor, 'desktop', t("Desktop")], [Tablet, 'tablet', t("Tablet")], [Smartphone, 'phone', t("Phone")]].map(([Icon, value, label]) => <button key={value} className="icon-button" aria-label={label} title={label} aria-pressed={device === value} onClick={() => setDevice(value)}><Icon size={15} /></button>)}
          </div>
          <span className="preview-size">{device === 'phone' ? '375 px' : device === 'tablet' ? '768 px' : t("Responsive")}</span>
          <button className="icon-button refresh-button" onClick={() => {
            if (!sizeError) setSource(code); else setNotice(sizeError);
            setFrameKey(value => value + 1);
          }} aria-label={t("Refresh preview")} title={t("Refresh")}><RotateCcw size={14} /></button>
          <button className="js-toggle" type="button" aria-pressed={scriptsEnabled} aria-label={t(scriptsEnabled ? 'Disable JavaScript in preview' : 'Run JavaScript in preview')} title={t(scriptsEnabled ? 'Disable JavaScript in preview' : 'Run JavaScript in preview')} onClick={() => setScriptsEnabled(value => !value)}>JS</button>
          <label className="auto-label"><input type="checkbox" checked={auto} onChange={event => setAuto(event.target.checked)} /><span className="toggle" />{t("Auto")}</label>
        </div>
        {source.trim() ? <PreviewFrame source={source} device={device} frameKey={frameKey} scriptsEnabled={scriptsEnabled} /> : <div className="preview-empty"><Code2 size={30} /><span>{t("Preview")}</span></div>}
        <div className="preview-status"><span className="preview-live"><span className="status-dot" />{auto ? t("Live preview") : t("Manual updates")}</span><PoweredBy /></div>
      </section>
    </SplitLayout>

    {createOpen && <Modal title={t("Create a share link")} onClose={closeCreate} className="create-modal">
      <form onSubmit={createLink} className="create-form">
        <div className="field-label"><label htmlFor="share-password">{t('Create a password')}</label><span>{t('Required')}</span><input type="text" id="share-password" value={password} minLength={MIN_SHARE_PASSWORD_LENGTH} maxLength={128} autoComplete="new-password" onChange={event => { setPassword(event.target.value); setError(''); }} placeholder={t('At least 6 characters')} required autoFocus /></div>
        <div className="expiry-note"><Clock3 size={15} /><span>{t("Automatically expires after 24 hours")}</span></div>
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        {sizeError && <p className="form-error" role="alert">{t(sizeError)}</p>}
        {!code.trim() && <p className="form-error" role="alert">{t("Enter HTML before creating a link.")}</p>}
        <div className="modal-actions"><button className="button secondary" type="button" disabled={saving} onClick={closeCreate}>{t("Cancel")}</button><button className="button primary" type="submit" disabled={saving || !code.trim() || Boolean(sizeError)}>{saving ? <LoaderCircle size={16} className="spin" /> : <Link2 size={16} />}{saving ? t("Creating…") : t("Create link")}</button></div>
      </form>
    </Modal>}
    {share && <ShareModal preview={share} onClose={() => setShare(null)} />}
    {notice && <div className="toast" role="status">{t(notice)}</div>}
    {confirmAction && <Modal title={t(confirmAction.title)} onClose={() => setConfirmAction(null)}><p className="muted">{t(confirmAction.text)}</p><div className="modal-actions"><button className="button secondary" onClick={() => setConfirmAction(null)}>{t("Keep draft")}</button><button className="button primary" onClick={() => {
          confirmAction.action();
          setConfirmAction(null);
        }}>{t("Continue")}<ArrowRight size={16} /></button></div></Modal>}
    {fullscreen && <Modal title={t("Preview")} onClose={() => setFullscreen(false)} className="fullscreen-modal"><PreviewFrame source={source} device="desktop" frameKey={frameKey} scriptsEnabled={scriptsEnabled} /></Modal>}
  </div>;
}
function SharedEditor({ slug }) {
  const { t } = useI18n();
  const [meta, setMeta] = useState(null);
  const [document, setDocument] = useState(null);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const info = await api('/previews/' + encodeURIComponent(slug));
        if (!active) return;
        setMeta(info);
        window.document.title = info.title + ' — HTML Viewer';
        if (!info.protected) {
          const content = await api('/previews/' + encodeURIComponent(slug) + '/open', { method: 'POST', body: '{}' });
          if (active) setDocument(content);
        }
      } catch (err) {
        if (active) { setError(err.message); setUnavailable(err.status === 404 || err.status === 400); }
      } finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!meta) return;
    const deadline = new Date(meta.expiresAt).getTime();
    const check = () => {
      if (deadline > Date.now()) return;
      setDocument(null);
      setUnavailable(true);
      setError('This link has expired after 24 hours.');
    };
    check();
    const timer = setTimeout(check, Math.max(0, deadline - Date.now()));
    window.addEventListener('focus', check);
    window.document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(timer); window.removeEventListener('focus', check); window.document.removeEventListener('visibilitychange', check); };
  }, [meta]);

  async function unlock(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const content = await api('/previews/' + encodeURIComponent(slug) + '/open', { method: 'POST', body: JSON.stringify({ password }) });
      if (new Date(content.expiresAt).getTime() <= Date.now()) { setUnavailable(true); return; }
      setDocument(content);
      window.document.title = content.title + ' — HTML Viewer';
      setPassword('');
    } catch (err) { setError(err.message); if (err.status === 404) setUnavailable(true); }
    finally { setLoading(false); }
  }

  if (document && !unavailable) {
    // Shared edits stay in their own draft; they cannot replace the home draft.
    // Including creation time prevents reuse if a short slug is recycled later.
    const key = 'html-viewer-shared-draft:' + slug + ':' + document.createdAt;
    return <Editor key={key} initialDocument={document} draftKey={key} />;
  }

  return <div className="gate-page">
    <header className="gate-toolbar"><LanguageSwitcher /></header>
    <main className="gate-card">
      <a className="gate-brand" href="/" aria-label={t('HTML Viewer — Home')}><span className="gate-product-icon"><Code2 size={30} /></span><span>HTML Viewer</span></a>
      <h1>{unavailable ? t('Link expired or not found.') : meta?.protected ? t('Enter password') : loading ? t('Opening page…') : t('Unable to open this page.')}</h1>
      {meta?.protected && !unavailable && <form onSubmit={unlock} className="unlock-form">
        <div className="field-label"><label htmlFor="viewer-password">{t('Password')}</label><PasswordInput id="viewer-password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required maxLength={128} autoFocus placeholder={t('Password')} /></div>
        <button className="button primary full" disabled={loading}>{loading ? <LoaderCircle className="spin" size={16} /> : <LockKeyhole size={16} />}{loading ? t('Checking…') : t('Open file')}</button>
      </form>}
      {!meta && loading && <LoaderCircle size={24} className="spin gate-loading" aria-label={t('Opening page…')} />}
      {error && !unavailable && <p className="form-error" role="alert">{t(error)}</p>}
      {unavailable && <a href="/" className="button secondary full">{t('Back to home')}<ArrowRight size={16} /></a>}
      {(!meta || !meta.protected) && error && !unavailable && <button className="button secondary full" onClick={() => window.location.reload()}>{t('Try connecting again')}</button>}
      <div className="gate-footer"><PoweredBy /></div>
    </main>
  </div>;
}

export default function App() {
  const {
    t
  } = useI18n();
  const path = window.location.pathname;
  const match = path.match(new RegExp('^/(?:e|p)/([^/]+)/?$'));
  useEffect(() => {
    const legacy = window.location.pathname.match(new RegExp('^/p/([^/]+)/?$'));
    if (legacy) window.history.replaceState(null, '', '/e/' + legacy[1]);
  }, []);
  if (match) return <SharedEditor key={match[1]} slug={match[1]} />;
  if (path !== '/') return <div className="not-found"><Logo /><h1>{t("This page does not exist.")}</h1><a className="button primary" href="/">{t("Back to home")} <ArrowRight size={16} /></a></div>;
  return <Editor />;
}
