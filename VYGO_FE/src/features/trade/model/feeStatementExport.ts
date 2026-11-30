import { strToU8, zipSync } from 'fflate'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import type { FeeStatement } from '../api/marketplaceApi'

const englishHeaders = [
  'Order',
  'Currency',
  'Opening fee',
  'Period change',
  'Total fee',
  'Paid at cutoff',
  'Due at cutoff',
  'Credit at cutoff',
]
const vietnameseHeaders = [
  'Mã đơn',
  'Tiền tệ',
  'Phí đầu kỳ',
  'Phát sinh kỳ',
  'Tổng phí',
  'Đã trả đến chốt kỳ',
  'Còn phải trả',
  'Phí trả dư tại chốt kỳ',
]

function statementRows(statement: FeeStatement) {
  return statement.lines.map((line) => [
    line.number,
    statement.currency,
    line.openingCharge,
    line.periodCharge,
    line.totalCharge,
    line.paidToDate,
    line.due,
    line.credit,
  ])
}

const spreadsheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const documentRelationshipsNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRelationshipsNs = 'http://schemas.openxmlformats.org/package/2006/relationships'
const tableHeaderRow = 5

function textCell(address: string, value: string, style: number) {
  const text = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<c r="${address}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${text}</t></is></c>`
}

export function createFeeStatementWorkbook(statement: FeeStatement, vi: boolean) {
  const displayDate = (date: string) => (vi ? formatCalendarDate(date, 'vi') : date)
  const title = vi ? 'BẢNG ĐỐI SOÁT PHÍ SÀN VYGO' : 'VYGO MARKETPLACE FEE STATEMENT'
  const period = `${displayDate(statement.periodFrom)} – ${displayDate(statement.periodTo)}`
  const periodAndCurrency = vi
    ? `Kỳ đối soát: ${period} · Tiền tệ: ${statement.currency}`
    : `Statement period: ${period} · Currency: ${statement.currency}`
  const dueDate = `${vi ? 'Hạn trả' : 'Due date'}: ${displayDate(statement.dueOn)}`
  const headers = vi ? vietnameseHeaders : englishHeaders
  const widths = headers.map((header, index) => Math.max(header.length + 6, index < 2 ? 12 : 24))
  const rows = [headers, ...statementRows(statement)].map((row, rowIndex) => {
    const rowNumber = tableHeaderRow + rowIndex
    const cells = row.map((value, columnIndex) => {
      const address = `${'ABCDEFGH'[columnIndex]}${rowNumber}`
      if (typeof value === 'number') return `<c r="${address}" s="2"><v>${value}</v></c>`
      widths[columnIndex] = Math.max(widths[columnIndex], value.length + 4)
      return textCell(address, value, rowIndex === 0 ? 1 : 0)
    })
    return `<row r="${rowNumber}">${cells.join('')}</row>`
  })
  const columns = widths.map(
    (width, index) => `<col min="${index + 1}" max="${index + 1}" width="${Math.min(width, 255)}" customWidth="1"/>`,
  )
  const sheetName = vi ? 'Đối soát' : 'Fee statement'
  const numberFormatId = statement.currency === 'VND' ? 3 : 4

  const workbook = zipSync({
    '[Content_Types].xml': strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    </Types>`),
    '_rels/.rels': strToU8(`<Relationships xmlns="${packageRelationshipsNs}">
      <Relationship Id="rId1" Type="${documentRelationshipsNs}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`),
    'xl/workbook.xml': strToU8(`<workbook xmlns="${spreadsheetNs}" xmlns:r="${documentRelationshipsNs}">
      <sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships xmlns="${packageRelationshipsNs}">
      <Relationship Id="rId1" Type="${documentRelationshipsNs}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${documentRelationshipsNs}/styles" Target="styles.xml"/>
    </Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${spreadsheetNs}">
      <sheetFormatPr defaultRowHeight="16"/>
      <cols>${columns.join('')}</cols>
      <sheetData>
        <row r="1" ht="28" customHeight="1">${textCell('A1', title, 3)}</row>
        <row r="2">${textCell('A2', periodAndCurrency, 4)}</row>
        <row r="3">${textCell('A3', dueDate, 4)}</row>
        <row r="4" ht="8" customHeight="1"/>
        ${rows.join('')}
      </sheetData>
      <mergeCells count="3">
        <mergeCell ref="A1:H1"/><mergeCell ref="A2:H2"/><mergeCell ref="A3:H3"/>
      </mergeCells>
    </worksheet>`),
    'xl/styles.xml': strToU8(`<styleSheet xmlns="${spreadsheetNs}">
      <fonts count="3">
        <font><sz val="11"/><name val="Times New Roman"/></font>
        <font><b/><sz val="11"/><name val="Times New Roman"/></font>
        <font><b/><sz val="16"/><color rgb="FF185B45"/><name val="Times New Roman"/></font>
      </fonts>
      <fills count="3">
        <fill><patternFill patternType="none"/></fill>
        <fill><patternFill patternType="gray125"/></fill>
        <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2E8"/><bgColor indexed="64"/></patternFill></fill>
      </fills>
      <borders count="1"><border/></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="5">
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
        <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
        <xf numFmtId="${numberFormatId}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
        <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">
          <alignment horizontal="center" vertical="center"/>
        </xf>
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">
          <alignment horizontal="center" vertical="center"/>
        </xf>
      </cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
    </styleSheet>`),
  })
  return new Blob([workbook], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
