import { useEffect, useRef } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useI18n } from './i18n';

function Flag({ language }) {
  return <svg className="language-flag" viewBox="0 0 28 20" aria-hidden="true" focusable="false">
    {language === 'vi' ? <><path fill="#da251d" d="M0 0h28v20H0z" /><path fill="#ffdf00" d="m14 3 1.65 5.1H21l-4.33 3.15L18.33 16 14 12.85 9.67 16l1.66-4.75L7 8.1h5.35z" /></> : <>
      <path fill="#012169" d="M0 0h28v20H0z" /><path d="m0 0 28 20M28 0 0 20" stroke="#fff" strokeWidth="5" /><path d="m0 0 28 20M28 0 0 20" stroke="#c8102e" strokeWidth="2" /><path d="M14 0v20M0 10h28" stroke="#fff" strokeWidth="7" /><path d="M14 0v20M0 10h28" stroke="#c8102e" strokeWidth="4" />
    </>}
  </svg>;
}

export default function LanguageSwitcher() {
  const { language, setLanguage, t } = useI18n();
  const ref = useRef(null);
  useEffect(() => {
    const outside = event => { const details = ref.current; if (details && !details.contains(event.target)) details.open = false; };
    const escape = event => {
      if (event.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  return <details ref={ref} className="language-switcher">
    <summary aria-label={t('Choose language')} title={t('Choose language')}>
      <Flag language={language} /><span className="language-code">{language.toUpperCase()}</span><ChevronDown size={12} />
    </summary>
    <div className="language-menu" role="group" aria-label={t('Language options')}>
      {[['en', 'English'], ['vi', 'Tiếng Việt']].map(([value, label]) => <button key={value} type="button" aria-pressed={language === value} lang={value} onClick={() => {
        setLanguage(value);
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }}><Flag language={value} /><span>{label}</span>{language === value && <Check size={14} />}</button>)}
    </div>
  </details>;
}
