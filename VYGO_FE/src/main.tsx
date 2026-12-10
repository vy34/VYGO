import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import StartupScreen from './app/StartupScreen'
import { guardAgainstBrowserTranslation } from './shared/i18n/pageLanguage'
import './app/styles/base.css'
import './shared/styles/emphasis.css'
import './shared/styles/theme.css'
import './features/onboarding/styles/onboarding-ui.css'
import './features/onboarding/styles/seller-forms.css'
import './features/onboarding/styles/buyer-forms.css'
import './features/onboarding/styles/seller-verification.css'
import './shared/styles/form-layout.css'
import './features/onboarding/styles/seller-onboarding-appearance.css'
import './features/onboarding/styles/buyer-onboarding-appearance.css'
import './shared/styles/form-field-widths.css'
import './features/onboarding/styles/business-document-check.css'
import './shared/styles/list-pages.css'
import './shared/styles/tables.css'
import './shared/styles/register-cards.css'
import './shared/styles/workspace-headings.css'
import './shared/styles/mobile.css'

guardAgainstBrowserTranslation()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartupScreen />
    <App />
  </StrictMode>,
)
