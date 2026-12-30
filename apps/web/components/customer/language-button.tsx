import { setLocale, useLocale } from '@/lib/use-locale';

export function LanguageButton() {
  const { locale } = useLocale();
  const other = locale === 'en' ? 'km' : 'en';
  return (
    <button type="button" className="lang" lang={other} onClick={() => setLocale(other)}>
      <img className="lang-flag" src={other === 'km' ? '/flags/kh.svg' : '/flags/gb.svg'} alt="" />
      {other === 'km' ? 'ខ្មែរ' : 'English'}
    </button>
  );
}
