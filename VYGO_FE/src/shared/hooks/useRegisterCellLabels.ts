import { useEffect } from 'react'

const REGISTER_TABLES = '.sales-register table, .seller-products-table, .rfq-form-dialog .sales-grid > table'
const FILTER_ROWS = ['list-column-filters', 'seller-products-column-filters']

type Column = { label: string; card?: string }

/**
 * Header text for each visual column of the table's last plain header row (filter rows skipped), and the
 * header's data-card value: data-card="hide" keeps a secondary column (dates, destination, currency…) out
 * of the phone card; the desktop table still shows it.
 */
function columnLabels(table: HTMLTableElement): Column[] {
  const rows = [...(table.tHead?.rows ?? [])].filter((row) => !FILTER_ROWS.some((name) => row.classList.contains(name)))
  const header = rows.at(-1)
  if (!header) return []
  const labels: Column[] = []
  for (const cell of header.cells) {
    const label = cell.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    for (let i = 0; i < cell.colSpan; i++) labels.push({ label, card: cell.dataset.card })
  }
  return labels
}

function labelTable(table: HTMLTableElement) {
  const labels = columnLabels(table)
  if (!labels.length) return
  for (const body of table.tBodies) {
    for (const row of body.rows) {
      let column = 0
      for (const cell of row.cells) {
        const none: Column = { label: '' }
        const { label, card } = cell.colSpan === 1 ? (labels[column] ?? none) : none
        if (card) {
          if (cell.dataset.card !== card) cell.dataset.card = card
        } else if (cell.dataset.card !== undefined) {
          delete cell.dataset.card
        }
        if (label) {
          if (cell.dataset.label !== label) cell.dataset.label = label
        } else if (cell.dataset.label !== undefined) {
          delete cell.dataset.label
        }
        column += cell.colSpan
      }
    }
  }
}

/**
 * Register tables become stacked cards on phones (see register-cards.css); each cell then shows
 * its column name from data-label. Labels are derived from the header so no page has to repeat them.
 */
export function useRegisterCellLabels() {
  useEffect(() => {
    let frame = 0
    const run = () => {
      frame = 0
      document.querySelectorAll<HTMLTableElement>(REGISTER_TABLES).forEach(labelTable)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run)
    }
    run()
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])
}
