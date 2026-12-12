import { Component, type ReactNode } from 'react'
import { useLocale } from '../shared/i18n/LocaleProvider'

function PageLoadError() {
  const { locale } = useLocale()
  const vi = locale === 'vi'

  return (
    <div className="page-message" role="alert">
      <p>{vi ? 'Không thể hiển thị trang này.' : 'This page could not be displayed.'}</p>
      <button className="button" type="button" onClick={() => window.location.reload()}>
        {vi ? 'Tải lại trang' : 'Reload page'}
      </button>
    </div>
  )
}

export default class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <PageLoadError /> : this.props.children
  }
}
