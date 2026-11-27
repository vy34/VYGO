import { Children, Fragment, cloneElement, isValidElement, useState } from 'react'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { normalizeTableSearch } from './tableSearch'
import './table-column-filters.css'

type NodeProps = {
  children?: ReactNode
  colSpan?: number
  hidden?: boolean
  'aria-hidden'?: boolean | 'true' | 'false'
}

function elements(children: ReactNode): ReactElement<NodeProps>[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<NodeProps>(child)) return []
    return child.type === Fragment ? elements(child.props.children) : [child]
  })
}

function textContent(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => {
      if (typeof child === 'string' || typeof child === 'number') return String(child)
      if (
        !isValidElement<NodeProps>(child) ||
        child.props.hidden ||
        child.props['aria-hidden'] === true ||
        child.props['aria-hidden'] === 'true'
      )
        return ''
      return textContent(child.props.children)
    })
    .join(' ')
}

// For complete, locally loaded lists. Paginated lists must filter through their API.
export default function FilterableTable({
  searchableColumns,
  vi,
  children,
  className,
  filters: controlledFilters,
  onFiltersChange,
  manualFiltering = false,
  ...props
}: ComponentProps<'table'> & {
  searchableColumns: number[]
  vi: boolean
  filters?: Record<number, string>
  onFiltersChange?: (filters: Record<number, string>) => void
  manualFiltering?: boolean
}) {
  const [localFilters, setLocalFilters] = useState<Record<number, string>>({})
  const filters = controlledFilters ?? localFilters
  const setFilters = (value: Record<number, string>) => {
    setLocalFilters(value)
    onFiltersChange?.(value)
  }
  const parts = elements(children)
  const head = parts.find((part) => part.type === 'thead')
  const headings = elements(elements(head?.props.children)[0]?.props.children)
  const active = searchableColumns.filter((index) => normalizeTableSearch(filters[index] ?? ''))
  return (
    <table {...props} className={[className, 'column-search-table'].filter(Boolean).join(' ')}>
      {parts.map((part) => {
        if (part.type === 'thead' && searchableColumns.length)
          return cloneElement(
            part,
            {},
            <>
              {part.props.children}
              <tr className="table-column-filters">
                {headings.map((heading, index) => (
                  <td key={index}>
                    {searchableColumns.includes(index) && (
                      <div className="table-column-search">
                        <input
                          type="search"
                          maxLength={200}
                          value={filters[index] ?? ''}
                          aria-label={`${vi ? 'Tìm' : 'Search'}: ${textContent(heading.props.children)}`}
                          onChange={(event) => setFilters({ ...filters, [index]: event.target.value })}
                        />
                        {index === searchableColumns[0] && active.length > 0 && (
                          <button
                            type="button"
                            aria-label={vi ? 'Xóa bộ lọc cột' : 'Clear column filters'}
                            onClick={() => setFilters({})}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
            </>,
          )
        if (part.type !== 'tbody' || !active.length || manualFiltering) return part
        const rows = elements(part.props.children).filter((row) => {
          const cells = elements(row.props.children)
          if (cells.some((cell) => (cell.props.colSpan ?? 1) > 1)) return false
          return active.every((index) =>
            normalizeTableSearch(textContent(cells[index]?.props.children)).includes(
              normalizeTableSearch(filters[index]),
            ),
          )
        })
        return cloneElement(
          part,
          {},
          rows.length ? (
            rows
          ) : (
            <tr>
              <td colSpan={headings.length} role="status">
                {vi ? 'Không có dữ liệu phù hợp.' : 'No matching records.'}
              </td>
            </tr>
          ),
        )
      })}
    </table>
  )
}
