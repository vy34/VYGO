import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { workspacePath } from '../../auth/api/authApi'
import { useAuth } from '../../auth/providers/AuthProvider'
import { marketplaceApi } from '../api/marketplaceApi'
import { useOpenMarketplaceNotice } from './useOpenMarketplaceNotice'

export default function MarketplaceNoticeLink() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const { locale } = useLocale()
  const open = useOpenMarketplaceNotice()
  const [unavailableId, setUnavailableId] = useState<string>()

  useEffect(() => {
    const controller = new AbortController()
    void marketplaceApi
      .markNoticeRead(encodeURIComponent(id), controller.signal)
      .then((notices) => {
        if (controller.signal.aborted) return
        const notice = notices.find((item) => item.id === id.toLowerCase())
        if (notice) open(notice, true)
        else setUnavailableId(id)
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailableId(id)
      })
    return () => controller.abort()
  }, [id, open])

  if (unavailableId !== id)
    return (
      <div className="page-message" role="status">
        {locale === 'vi' ? 'Đang mở thông báo…' : 'Opening notification…'}
      </div>
    )

  return (
    <div className="page-message" role="alert">
      <p>{locale === 'vi' ? 'Không mở được thông báo này.' : 'This notification could not be opened.'}</p>
      <Link className="button" to={`${user ? workspacePath(user) : '/'}?notifications=1`} replace>
        {locale === 'vi' ? 'Xem các thông báo khác' : 'View other notifications'}
      </Link>
    </div>
  )
}
