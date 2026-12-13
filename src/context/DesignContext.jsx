import { DesignContext, useAuth } from '../hooks/store'
import { useState } from 'react'

export function DesignProvider({ children }) {
  const { user } = useAuth()
  const [saved, setDesigns] = useState({})
  const designs = Object.fromEntries(
    Object.entries(saved).filter(([, d]) => !d.owner || d.owner === user?.id),
  )

  const saveDesign = (productId, design) => {
    setDesigns((current) => {
      const next = { ...current }

      if (!design.images.front && !design.images.back) {
        delete next[productId]
      } else {
        next[productId] = { ...design, owner: user?.id }
      }
      return next
    })
  }

  return <DesignContext.Provider value={{ designs, saveDesign }}>{children}</DesignContext.Provider>
}
