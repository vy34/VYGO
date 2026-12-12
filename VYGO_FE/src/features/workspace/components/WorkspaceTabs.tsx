import { Link, Outlet, useLocation } from 'react-router'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { matchesWorkspaceTab, type WorkspaceGroup } from '../model/workspaceGroups'

export default function WorkspaceTabs({ group }: { group: WorkspaceGroup }) {
  const { locale } = useLocale()
  const { pathname } = useLocation()

  return (
    <>
      <nav className="ss-section-tabs" aria-label={group[locale]}>
        {group.tabs.map((tab) => (
          <Link key={tab.path} to={tab.path} aria-current={matchesWorkspaceTab(tab, pathname) ? 'page' : undefined}>
            {tab[locale]}
          </Link>
        ))}
      </nav>
      <Outlet />
    </>
  )
}
