import { useState } from 'react'
import { useUI } from '../hooks/useUI'

function BankIcon({ name, bank }) {
  const [failed, setFailed] = useState(0)
  const local = bank.id === 'golomtbank' ? null : '/images/banks/' + bank.id + '.webp'
  const logo = [bank.logo, local].filter(Boolean)[failed]
  if (!logo)
    return <span aria-hidden="true" className="bank-initials">{name.slice(0, 1).toUpperCase()}</span>
  return <img width="40" height="40" alt="" src={logo} referrerPolicy="no-referrer"
    onError={() => setFailed((count) => count + 1)} />
}

export default function BankApps({ banks }) {
  const { t, lang } = useUI()
  return (
    <section className="bank-apps" aria-labelledby="bank-apps-title">
      <h2 id="bank-apps-title" className="font-semibold mb-3">{t('Банкны апп', 'Banking apps')}</h2>
      <div className="bank-grid">
        {banks.map((bank) => {
          const name = bank[lang]
          const subtitle = bank.showGolomt && t('Голомт банк', 'Golomt Bank')
          return (
            <a key={bank.link} className="bank-tile" href={bank.link} rel="noreferrer"
              title={subtitle ? name + ' · ' + subtitle : name}>
              <BankIcon name={name} bank={bank} />
              <span>{name}{subtitle && <small className="block text-stone">{subtitle}</small>}</span>
            </a>
          )
        })}
      </div>
    </section>
  )
}
