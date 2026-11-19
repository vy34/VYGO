/** Shared A4 layout for RFQs and quotations. */
export const commercialPrintStyles = `
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #edf0ed; color: #111; font: 12pt/1.35 "Times New Roman", Times, serif; }
  .sheet { width: 210mm; margin: 24px auto; padding: 14mm; background: white; box-shadow: 0 2px 16px #182a2114; }
  .masthead { display: grid; grid-template-columns: minmax(0, 1fr) 160px; gap: 24px; align-items: start; }
  .eyebrow { margin: 0 0 4px; font-size: 10pt; text-transform: uppercase; }
  .company { font-size: 13pt; font-weight: 700; overflow-wrap: anywhere; }
  .reference { text-align: right; font-size: 11pt; }
  .reference strong { font-size: 12pt; }
  .reference div { margin-top: 3px; }
  .title { margin: 18px 0 14px; text-align: center; }
  h1 { margin: 0 0 5px; font-size: 18pt; line-height: 1.3; }
  .title p { margin: 0; font-size: 11pt; }
  .draft { display: inline-block; margin-top: 8px; padding: 3px 12px; border: 1px dashed #777; font-size: 10pt; font-weight: 700; }
  .details { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 5px 10px; margin: 0 0 14px; }
  dt { color: #111; }
  dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .items { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 0 0 18px; font-size: 11.5pt; }
  .items th, .items td { border: 1px solid #555; padding: 7px; vertical-align: top; overflow-wrap: anywhere; }
  .items th { background: #f2f2f2; text-align: center; font-weight: 700; }
  .items th:first-child { white-space: nowrap; padding-inline: 3px; }
  .items td { white-space: pre-wrap; }
  .items .center { text-align: center; }
  .items .quantity { text-align: right; font-variant-numeric: tabular-nums; }
  .items .blank td { height: 26px; border-top-style: dotted; border-bottom-style: dotted; }
  .items .summary td { background: #fafafa; font-size: 11pt; text-align: right; }
  h2 { margin: 0 0 10px; font-size: 12pt; font-weight: 700; text-transform: uppercase; }
  .terms { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 22px; margin: 0; }
  .term { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 8px; }
  .term.full { grid-column: 1 / -1; }
  .notes { margin-top: 10px; }
  .notes p { margin: 5px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .notes strong { font-size: 12pt; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 18px; text-align: center; break-inside: avoid; }
  .signatures strong { display: block; font-size: 12pt; text-transform: uppercase; }
  .signatures em { display: block; margin-top: 3px; font-size: 11pt; }
  .signature-space { height: 44px; }
  .signature-name { min-height: 20px; }
  .document-note { margin: 10px 0 0; padding-top: 9px; border-top: 1px solid #aaa; font-size: 9.5pt; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  h2 { break-after: avoid; }
  @media print {
    body { background: white; color: #111; }
    .sheet { width: auto; margin: 0; padding: 0; box-shadow: none; }
    .items th, .items .summary td { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  }
`
