import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import './index.css'
import './shared/styles/emphasis.css'
import './shared/styles/theme.css'
import './shared/styles/onboarding-ui.css'
import './shared/styles/seller-forms.css'
import './shared/styles/buyer-forms.css'
import './shared/styles/seller-verification.css'
import './shared/styles/form-layout.css'
import './shared/styles/seller-onboarding-appearance.css'
import './shared/styles/buyer-onboarding-appearance.css'
import './shared/styles/form-field-widths.css'
import './shared/styles/business-document-check.css'
import './shared/styles/list-pages.css'
import './shared/styles/workspace-headings.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
