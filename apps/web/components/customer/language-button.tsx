import { setLocale, useLocale } from '@/lib/use-locale';

/** The flag of the other language. A tap switches to it. */
export function LanguageButton() {
  const { locale } = useLocale();
  const other = locale === 'en' ? 'km' : 'en';
  return (
    <button
      type="button" className="lang" lang={other} aria-label={other === 'km' ? 'ខ្មែរ' : 'English'}
      title={other === 'km' ? 'ខ្មែរ' : 'English'} onClick={() => setLocale(other)}
    >
      <img className="lang-flag" src={other === 'km' ? '/flags/kh.svg' : '/flags/gb.svg'} alt="" />
    </button>
  );
}
