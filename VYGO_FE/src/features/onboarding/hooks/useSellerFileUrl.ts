import { useEffect, useState } from 'react'
import { getSellerFile } from '../model/sellerOnboarding'
import type { SellerAttachment } from '../model/sellerOnboarding'

export function useSellerFileUrl(userId: string, attachment: SellerAttachment | null) {
  const [loaded, setLoaded] = useState<{ id: string; url: string; missing: boolean } | null>(null)
  useEffect(() => {
    let active = true
    let url = ''
    if (attachment)
      void getSellerFile(userId, attachment).then((file) => {
        if (!active) return
        if (file) url = URL.createObjectURL(file)
        setLoaded({ id: attachment.id, url, missing: !file })
      })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [userId, attachment])
  return attachment && loaded?.id === attachment.id ? loaded : { url: '', missing: false }
}
