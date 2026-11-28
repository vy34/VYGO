type LocationTerms = { destination: string; incoterm?: string; incotermPlace?: string }

export function incotermLocationError(terms: LocationTerms) {
  if ((terms.incotermPlace?.length ?? 0) <= 300) return null
  return terms.incoterm === 'DAP' && !hasSeparateDapPlace(terms) ? 'destination' : 'incotermPlace'
}

export function hasSeparateDapPlace(terms: LocationTerms) {
  return (
    terms.incoterm === 'DAP' && !!terms.incotermPlace?.trim() && terms.incotermPlace.trim() !== terms.destination.trim()
  )
}

export function initializeIncotermLocation<T extends LocationTerms>(terms: T): T {
  return terms.incoterm === 'DAP' && !hasSeparateDapPlace(terms)
    ? { ...terms, incotermPlace: terms.destination }
    : terms
}

export function changeIncotermLocation<T extends LocationTerms>(
  current: T,
  patch: Partial<T>,
  separateDapPlace: boolean,
): T {
  const next = { ...current, ...patch }
  if ('incoterm' in patch && next.incoterm !== current.incoterm) {
    if (next.incoterm === 'DAP') return { ...next, incotermPlace: next.destination }
    if (current.incoterm === 'DAP' && !separateDapPlace) return { ...next, incotermPlace: '' }
  }
  return next.incoterm === 'DAP' && !separateDapPlace ? { ...next, incotermPlace: next.destination } : next
}
