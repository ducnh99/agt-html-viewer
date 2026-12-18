import { useCallback, useEffect, useMemo, useState } from 'react';
import { readLocal, saveLocal } from './api';
import { LANGUAGE_KEY, LanguageContext, translate } from './i18n';

export default function LanguageProvider({ children }) {
  const [language, updateLanguage] = useState(() => readLocal(LANGUAGE_KEY, 'en') === 'vi' ? 'vi' : 'en');
  const setLanguage = useCallback(value => {
    if (value === 'en' || value === 'vi') updateLanguage(value);
  }, []);
  const t = useCallback((message, values) => translate(language, message, values), [language]);

  useEffect(() => {
    document.documentElement.lang = language;
    saveLocal(LANGUAGE_KEY, language);
    if (window.location.pathname === '/') document.title = translate(language, 'HTML Viewer - Powered by Agentic');
  }, [language]);

  useEffect(() => {
    const sync = event => {
      if (event.key !== LANGUAGE_KEY) return;
      try { setLanguage(JSON.parse(event.newValue) === 'vi' ? 'vi' : 'en'); }
      catch { setLanguage('en'); }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [setLanguage]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
