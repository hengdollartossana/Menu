import { setLocale, useLocale } from '@/lib/use-locale';

export function LanguageButton() {
  const { locale } = useLocale();
  const other = locale === 'en' ? 'km' : 'en';
  return (
    <button type="button" className="lang" lang={other} onClick={() => setLocale(other)}>
      {other === 'km' ? 'ខ្មែរ' : 'English'}
    </button>
  );
}
