import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { ApiError } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { authAppearanceMessages } from '../../../shared/i18n/authAppearanceMessages'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useAuth } from '../providers/AuthProvider'
import { authApi, workspacePath, needsEmailVerification } from '../api/authApi'
import { readAuthNavigation } from '../model/authNavigation'
import AuthBrandStory from '../components/AuthBrandStory'
import '../styles/login-required.css'
import '../styles/AuthPage.css'
import { needsBuyerOnboarding, onboardingDestination } from '../../onboarding/model/buyerOnboarding'
import { needsSellerOnboarding, sellerOnboardingDestination } from '../../onboarding/model/sellerOnboarding'

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register'
  const { locale, t, errorText } = useLocale()
  const copy = authAppearanceMessages[locale]
  const heading = registering ? copy.register : copy.login
  const { user, loading, acceptSession } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const navigation = readAuthNavigation(location.state)
  const [displayName, setDisplayName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [role, setRole] = useState<'Buyer' | 'Seller'>(() =>
    new URLSearchParams(location.search).get('role') === 'Seller' ? 'Seller' : 'Buyer',
  )
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  if (user)
    return (
      <Navigate
        to={
          needsEmailVerification(user)
            ? '/verify-email'
            : needsBuyerOnboarding(user)
              ? onboardingDestination(navigation.from)
              : needsSellerOnboarding(user)
                ? sellerOnboardingDestination(navigation.from)
                : (navigation.from ?? workspacePath(user))
        }
        replace
      />
    )

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const fields: Record<string, string> = {}
    if (registering && (displayName.trim().length < 2 || displayName.trim().length > 200))
      fields.displayName = 'NAME_LENGTH'
    if (registering && !companyName.trim()) fields.companyName = 'COMPANY_NAME_REQUIRED'
    else if (registering && (companyName.trim().length < 2 || companyName.trim().length > 200))
      fields.companyName = 'COMPANY_NAME_LENGTH'
    if (!email.trim()) fields.email = 'EMAIL_REQUIRED'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254)
      fields.email = 'EMAIL_INVALID'
    if (!password) fields.password = 'PASSWORD_REQUIRED'
    else if (password.length > 128 || (registering && password.length < 10)) fields.password = 'PASSWORD_LENGTH'
    if (registering && password !== confirmation) fields.confirmation = 'PASSWORD_MISMATCH'
    setErrors(fields)
    setFailure(null)
    if (Object.keys(fields).length) return
    setSubmitting(true)
    try {
      const session = registering
        ? await authApi.register({
            displayName: displayName.trim(),
            companyName: companyName.trim(),
            email: email.trim(),
            password,
            role,
          })
        : await authApi.login({ email: email.trim(), password })
      acceptSession(session)
      if (needsEmailVerification(session.user)) {
        void navigate('/verify-email', { replace: true })
        return
      }
      const destination = needsBuyerOnboarding(session.user)
        ? onboardingDestination(navigation.from)
        : needsSellerOnboarding(session.user)
          ? sellerOnboardingDestination(navigation.from)
          : (navigation.from ?? workspacePath(session.user))
      void navigate(destination, { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        setFailure(error.code)
        const fieldErrors: Record<string, string> = {}
        for (const [field, codes] of Object.entries(error.errors)) {
          fieldErrors[field.charAt(0).toLowerCase() + field.slice(1)] = codes[0]
        }
        if (error.code === 'EMAIL_IN_USE') fieldErrors.email = error.code
        setErrors(fieldErrors)
      } else setFailure('NETWORK_ERROR')
    } finally {
      setSubmitting(false)
    }
  }

  const fieldError = (field: string) =>
    errors[field] ? (
      <span className="field-error" id={`${field}-error`}>
        {errorText(errors[field])}
      </span>
    ) : null
  return (
    <div className={`auth-layout auth-layout-editorial auth-layout-${mode}`}>
      <AuthBrandStory />
      <section className="auth-panel" aria-labelledby="auth-title">
        <header className="auth-form-heading">
          <h1 id="auth-title">
            <OverviewIcon name="document" size={24} />
            <span>
              {heading.lead} <em>{heading.accent}</em>
            </span>
          </h1>
          <p className="auth-description">{registering ? t.registerIntro : t.loginIntro}</p>
        </header>
        {navigation.reason === 'login-required' && <ToastNotice>{t.loginRequiredReturn}</ToastNotice>}
        {loading && (
          <p className="form-notice" role="status">
            {t.sessionChecking}
          </p>
        )}
        {failure && (
          <ToastNotice variant="error">
            {failure === 'NETWORK_ERROR' ? t.connectionError : errorText(failure)}
          </ToastNotice>
        )}
        <form
          onSubmit={(event) => {
            void submit(event)
          }}
          noValidate
        >
          <fieldset
            className={`form-fields${registering ? ' auth-register-fields' : ''}`}
            disabled={submitting || loading}
          >
            {registering && (
              <fieldset className="role-picker">
                <legend>{t.chooseRole}</legend>
                <div className="role-options">
                  {(['Buyer', 'Seller'] as const).map((value) => (
                    <label key={value} className={`role-option ${role === value ? 'selected' : ''}`}>
                      <input
                        type="radio"
                        name="role"
                        value={value}
                        checked={role === value}
                        onChange={() => setRole(value)}
                      />
                      <strong>{t[value]}</strong>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {registering && (
              <div className="form-field" data-field-size="text">
                <label htmlFor="displayName">
                  {t.displayName}
                  <span className="form-required" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="displayName"
                  name="displayName"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  autoComplete="name"
                  maxLength={200}
                  required
                  aria-invalid={Boolean(errors.displayName)}
                  aria-describedby={errors.displayName ? 'displayName-error' : undefined}
                />
                {fieldError('displayName')}
              </div>
            )}
            <div className="form-field" data-field-size="standard">
              <label htmlFor="email">
                {t.email}
                <span className="form-required" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={254}
                required
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
              />
              {fieldError('email')}
            </div>
            {registering && (
              <div className="form-field auth-field-wide" data-field-size="text">
                <label htmlFor="companyName">
                  {t.companyName}
                  <span className="form-required" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="companyName"
                  name="companyName"
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  autoComplete="organization"
                  maxLength={200}
                  required
                  aria-invalid={Boolean(errors.companyName)}
                  aria-describedby={errors.companyName ? 'companyName-error' : undefined}
                />
                {fieldError('companyName')}
              </div>
            )}
            <div className="form-field" data-field-size="standard">
              <label htmlFor="password">
                {t.password}
                <span className="form-required" aria-hidden="true">
                  *
                </span>
              </label>
              <div className="password-input">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  maxLength={128}
                  required
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : registering ? 'password-hint' : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                  aria-controls={registering ? 'password confirmation' : 'password'}
                >
                  <OverviewIcon name={showPassword ? 'eyeOff' : 'eye'} size={20} />
                </button>
              </div>
              {fieldError('password')}
            </div>
            {registering && (
              <>
                <div className="form-field" data-field-size="standard">
                  <label htmlFor="confirmation">
                    {t.confirmPassword}
                    <span className="form-required" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id="confirmation"
                    name="confirmation"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    autoComplete="new-password"
                    maxLength={128}
                    required
                    aria-invalid={Boolean(errors.confirmation)}
                    aria-describedby={errors.confirmation ? 'confirmation-error' : undefined}
                  />
                  {fieldError('confirmation')}
                </div>
              </>
            )}
            {registering && (
              <span className="field-hint auth-password-hint" id="password-hint">
                {t.passwordHint}
              </span>
            )}
            <div className="auth-form-actions">
              <button className="button form-submit" type="submit">
                {submitting ? (registering ? t.creatingAccount : t.signingIn) : registering ? t.signUp : t.signIn}
                <OverviewIcon name="arrow" size={18} />
              </button>
            </div>
          </fieldset>
        </form>
        <p className="session-hint">
          <OverviewIcon name="shield" size={15} />
          <span>{t.sessionHint}</span>
        </p>
        <p className="auth-switch auth-switch-links">
          <span>
            {registering ? t.hasAccount : t.noAccount}{' '}
            <Link
              to={
                registering ? '/login' : navigation.from?.startsWith('/seller') ? '/register?role=Seller' : '/register'
              }
              state={navigation}
            >
              {registering ? t.signIn : t.signUp}
            </Link>
          </span>
          {!registering && <Link to="/forgot-password">{locale === 'vi' ? 'Quên mật khẩu?' : 'Forgot password?'}</Link>}
        </p>
      </section>
    </div>
  )
}
