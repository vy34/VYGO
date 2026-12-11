import { useEffect, useLayoutEffect } from 'react'
import type { RefObject } from 'react'

/** Mirrors quotation validation errors onto the actual controls as aria-invalid / aria-required. */
export function useQuotationFieldAria(
  form: RefObject<HTMLFormElement | null>,
  errors: Record<string, string>,
  tab: string,
  editing: boolean,
) {
  useEffect(() => {
    form.current?.querySelectorAll<HTMLElement>('[data-quotation-field]').forEach((wrapper) => {
      const control = wrapper.querySelector('input:not([aria-hidden="true"]), select, textarea')
      control?.setAttribute('aria-invalid', String(!!errors[wrapper.dataset.quotationField ?? '']))
      control?.setAttribute(
        'aria-required',
        String(!!control.hasAttribute('required') || !!wrapper.querySelector(':scope > .quotation-required')),
      )
    })
  }, [form, errors, tab, editing])
}

/**
 * Publishes the heights of the sticky document header, tab strip and action toolbar as CSS variables
 * so the scrollable body of a document dialog can size itself.
 */
export function useStickyDocumentHeader(
  form: RefObject<HTMLFormElement | null>,
  enabled: boolean,
  editing: boolean,
  documentId: string | undefined,
) {
  useLayoutEffect(() => {
    if (!enabled) return
    const element = form.current
    const header = element?.querySelector<HTMLElement>('.sales-header-fields')
    const tabs = element?.querySelector<HTMLElement>('.sales-tabs')
    const actions = element?.parentElement?.querySelector<HTMLElement>(':scope > .sales-toolbar')
    if (!element || !header || !tabs) return
    const measure = () => {
      element.style.setProperty('--quotation-header-height', `${header.getBoundingClientRect().height}px`)
      element.style.setProperty('--quotation-tabs-height', `${tabs.getBoundingClientRect().height}px`)
      element.style.setProperty('--quotation-actions-height', `${actions?.getBoundingClientRect().height ?? 0}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    observer.observe(tabs)
    if (actions) observer.observe(actions)
    return () => observer.disconnect()
  }, [form, enabled, editing, documentId])
}
