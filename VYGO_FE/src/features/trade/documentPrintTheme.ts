/** A self-contained print window uses the current VYGO palette too. */
export function documentPrintTheme() {
  const theme = getComputedStyle(document.documentElement)
  const token = (name: string) => theme.getPropertyValue(name).trim()
  return `body{font:14px/1.6 ${token('--vygo-font-sans')};color:${token('--vygo-ink')};margin:28px;background:white}
    h1{font-size:22px;line-height:1.4;padding-bottom:12px;border-bottom:3px solid ${token('--vygo-yellow')}}
    h2{font-size:18px}table{border-collapse:collapse;width:100%;margin:20px 0}
    th,td{border:1px solid ${token('--vygo-trade-line')};padding:8px;text-align:left;vertical-align:top}
    th{background:${token('--vygo-trade-heading')};font-weight:600}
    p,td{white-space:pre-wrap;overflow-wrap:anywhere}.draft{color:${token('--vygo-error')}}
    dl{display:grid;grid-template-columns:180px 1fr;gap:10px}dt{color:${token('--vygo-muted')}}dd{margin:0}
    @media print{body{margin:12mm}thead{display:table-header-group}tr{break-inside:avoid}}`
}
