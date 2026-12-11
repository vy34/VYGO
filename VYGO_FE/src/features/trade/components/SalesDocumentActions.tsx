import { useId, useRef, useState } from 'react'
import { actionLabel } from '../model/salesLabels'
import type { SalesKind } from '../api/salesTypes'
import { actionTone } from '../model/actionTone'
import '../styles/sales-document-actions.css'

const additionalActions = new Set(['Create:Contract', 'Create:Advance', 'Cancel', 'Close', 'Hold', 'Finalize'])

export default function SalesDocumentActions({
  actions,
  kind,
  buyer,
  vi,
  busy,
  onChoose,
}: {
  actions: string[]
  kind: SalesKind
  buyer: boolean
  vi: boolean
  busy: boolean
  onChoose: (action: string) => void
}) {
  const menuId = useId()
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 320 })
  const available = actions.filter(
    (action) => !['Create:Issue', 'Create:Receipt', 'Create:Invoice', 'Create:Credit', 'Allocate'].includes(action),
  )
  const secondary = available
    .filter(
      (action) =>
        additionalActions.has(action) ||
        (kind === 'Order' && action.startsWith('Create:')) ||
        (buyer && kind === 'Quotation' && action === 'Accept'),
    )
    .sort((a, b) => Number(a === 'Cancel') - Number(b === 'Cancel'))
  const primary = available.filter((action) => !secondary.includes(action))
  const orderLabels: Record<string, [string, string]> = {
    'Create:Delivery': ['Giao hàng', 'Ship goods'],
    'Create:Payment': ['Ghi nhận thanh toán', 'Record payment'],
    'Create:Advance': ['Ghi nhận tiền cọc', 'Record deposit'],
    'Create:Contract': ['Hợp đồng', 'Contract'],
    Hold: ['Tạm dừng đơn hàng', 'Put order on hold'],
    Close: ['Đóng phần còn lại', 'Close remainder'],
    Finalize: ['Hoàn tất đơn hàng', 'Complete order'],
  }
  const label = (action: string) =>
    action === 'Confirm'
      ? kind === 'Payment'
        ? vi
          ? 'Xác nhận đã nhận tiền'
          : 'Confirm funds received'
        : vi
          ? 'Xác nhận'
          : 'Confirm'
      : kind === 'Order' && orderLabels[action]
        ? orderLabels[action][vi ? 0 : 1]
        : action === 'Create:Order' && kind === 'Contract'
          ? vi
            ? 'Lập đơn từ hợp đồng'
            : 'Create order from contract'
          : action === 'Create:Order' && buyer
            ? vi
              ? 'Đặt hàng từ báo giá'
              : 'Place order from quote'
            : actionLabel(action, vi, kind)
  const groups = [
    {
      title: vi ? 'Chứng từ & thanh toán' : 'Documents & payments',
      actions: secondary.filter((action) => action.startsWith('Create:') || action === 'Allocate'),
    },
    {
      title: vi ? 'Quản lý đơn' : 'Order management',
      actions: secondary.filter((action) => !action.startsWith('Create:') && action !== 'Allocate'),
    },
  ].filter((group) => group.actions.length > 0)
  const choose = (action: string) => {
    menu.current?.hidePopover()
    onChoose(action)
  }
  return (
    <>
      {primary.map((action) => (
        <button
          type="button"
          key={action}
          data-tone={kind === 'Order' && action === 'Create:Delivery' ? 'primary' : actionTone(action)}
          disabled={busy}
          onClick={() => onChoose(action)}
        >
          {label(action)}
        </button>
      ))}
      {secondary.length <= 2 &&
        secondary.map((action) => (
          <button
            type="button"
            key={action}
            data-tone={actionTone(action)}
            disabled={busy}
            onClick={() => onChoose(action)}
          >
            {label(action)}
          </button>
        ))}
      {secondary.length > 2 && (
        <>
          <button
            type="button"
            popoverTarget={menuId}
            aria-expanded={open}
            aria-controls={menuId}
            disabled={busy}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              const width = Math.min(300, window.innerWidth - 24)
              const above = bounds.top > window.innerHeight / 2
              setPosition({
                left: Math.max(12, Math.min(bounds.right - width, window.innerWidth - width - 12)),
                top: above ? bounds.top - 8 : bounds.bottom + 8,
                maxHeight: Math.max(44, (above ? bounds.top : window.innerHeight - bounds.bottom) - 20),
              })
              if (menu.current) menu.current.dataset.above = String(above)
            }}
          >
            {kind === 'Order' ? (vi ? 'Thao tác khác' : 'Other actions') : vi ? 'Thêm' : 'More'}{' '}
            <span aria-hidden="true">⋯</span>
          </button>
          <div
            ref={menu}
            id={menuId}
            popover="auto"
            className="sales-document-actions"
            role="group"
            aria-label={vi ? 'Thao tác bổ sung' : 'Additional actions'}
            style={position}
            onToggle={(event) => {
              const visible = event.currentTarget.matches(':popover-open')
              setOpen(visible)
              if (visible) event.currentTarget.querySelector('button')?.focus()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                menu.current?.hidePopover()
              }
            }}
          >
            {groups.map((group) => (
              <section className="sales-action-group" key={group.title} aria-label={group.title}>
                <h4>{group.title}</h4>
                {group.actions.map((action) => (
                  <button
                    type="button"
                    key={action}
                    data-tone={actionTone(action) === 'danger' ? 'danger' : undefined}
                    disabled={busy}
                    onClick={() => choose(action)}
                  >
                    {label(action)}
                  </button>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}
