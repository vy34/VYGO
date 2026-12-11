import { Link } from 'react-router'
import type { SalesDoc } from '../api/salesTypes'

type Props = {
  doc: SalesDoc | null
  isNew: boolean
  base: string
  vi: boolean
  /** Opens the source contract, asking to discard unsaved changes first. */
  onOpenSource: (contractId: string) => void
}

/** Link(s) from an order to the contract it was created from. Renders nothing when there is none. */
export default function ContractSourceReference({ doc, isNew, base, vi, onOpenSource }: Props) {
  const creatingFromContract = isNew && doc?.kind === 'Contract'
  const contractSources = !isNew ? (doc?.sources?.filter((source) => source.kind === 'Contract') ?? []) : []
  if (!creatingFromContract && !contractSources.length) return null
  return (
    <div className="contract-source-reference">
      <span>{vi ? 'Hợp đồng nguồn' : 'Source contract'}</span>
      <div>
        {creatingFromContract ? (
          <Link
            to={`${base}/${doc.id}`}
            onClick={(event) => {
              event.preventDefault()
              onOpenSource(doc.id)
            }}
          >
            {doc.number}
          </Link>
        ) : (
          contractSources.map((source) => (
            <Link key={source.id} to={`${base}/${source.id}`}>
              {source.number}
            </Link>
          ))
        )}
      </div>
    </div>
  )
}
