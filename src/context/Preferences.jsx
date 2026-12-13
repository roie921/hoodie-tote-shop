import { useEffect, useState } from 'react'
import { UI, labels } from '../hooks/useUI'
export function Preferences({ children }) {
  const [lang, setLang] = useState(() => (localStorage.getItem('ag.lang') === 'en' ? 'en' : 'mn'))
  const [dark, setDark] = useState(() => localStorage.getItem('ag.theme') === 'dark')
  const t = (mn, en) =>
    en === undefined ? (labels[mn]?.[Number(lang === 'en')] ?? mn) : lang === 'en' ? en : mn
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.classList.toggle('dark', dark)
    document.title = lang === 'mn' ? 'AG | Захиалгат хувцас, цүнх' : 'AG | Custom apparel & totes'
    localStorage.setItem('ag.lang', lang)
    localStorage.setItem('ag.theme', dark ? 'dark' : 'light')
  }, [lang, dark])
  return <UI.Provider value={{ t, lang, setLang, dark, setDark }}>{children}</UI.Provider>
}
