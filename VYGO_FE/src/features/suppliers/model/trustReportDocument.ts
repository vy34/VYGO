import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'

type SummaryDocument = {
  vi: boolean
  supplierName: string
  overview: [string, string][]
  checks: { title: string; rows: [string, string][] }[]
  declarations: string[]
  disclaimer: string
  privacy: string
}

export async function trustReportDocument(summary: SummaryDocument): Promise<Blob> {
  const { vi } = summary
  const heading = (text: string) =>
    new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 160 }, keepNext: true })
  const paragraph = (text: string) => new Paragraph({ text, spacing: { after: 120 } })
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'D4DFCC' }
  const table = (rows: [string, string][]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      columnWidths: [2700, 6938],
      borders: {
        top: border,
        bottom: border,
        left: border,
        right: border,
        insideHorizontal: border,
        insideVertical: border,
      },
      rows: rows.map(
        ([label, value], index) =>
          new TableRow({
            children: [label, value].map(
              (text, column) =>
                new TableCell({
                  width: { size: column === 0 ? 2700 : 6938, type: WidthType.DXA },
                  shading: { fill: column === 0 || index % 2 ? 'F0F5EA' : 'FFFFFF' },
                  margins: { top: 110, bottom: 110, left: 140, right: 140 },
                  children: text.split(/\r?\n/).map(
                    (line) =>
                      new Paragraph({
                        spacing: { after: 40 },
                        children: [
                          new TextRun({
                            text: line,
                            bold: column === 0,
                            size: 21,
                            color: column === 0 ? '365746' : '173D32',
                          }),
                        ],
                      }),
                  ),
                }),
            ),
          }),
      ),
    })

  return Packer.toBlob(
    new Document({
      creator: 'VYGO',
      title: vi ? 'Tóm tắt xác minh công khai' : 'Public verification summary',
      description: summary.supplierName,
      styles: {
        default: {
          document: { run: { font: 'Arial', size: 22, color: '173D32' }, paragraph: { spacing: { line: 276 } } },
        },
        paragraphStyles: [
          {
            id: 'Heading1',
            name: 'Heading 1',
            basedOn: 'Normal',
            next: 'Normal',
            quickFormat: true,
            run: { font: 'Arial', bold: true, size: 26, color: '175C43' },
          },
        ],
      },
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 },
            },
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({ text: 'VYGO  ·  ', size: 18, color: '617568' }),
                    new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '617568' }),
                  ],
                }),
              ],
            }),
          },
          children: [
            new Paragraph({
              children: [new TextRun({ text: 'VYGO', bold: true, size: 32, color: '175C43' })],
              spacing: { after: 120 },
            }),
            new Paragraph({
              text: vi ? 'TÓM TẮT XÁC MINH CÔNG KHAI' : 'PUBLIC VERIFICATION SUMMARY',
              heading: HeadingLevel.TITLE,
              spacing: { after: 140 },
              keepNext: true,
            }),
            new Paragraph({
              children: [new TextRun({ text: summary.supplierName, bold: true, size: 26 })],
              spacing: { after: 240 },
              keepNext: true,
            }),
            table(summary.overview),
            heading(vi ? '1. Kết quả xác minh' : '1. Verification results'),
            ...summary.checks.flatMap((check, index) => [
              new Paragraph({
                children: [new TextRun({ text: `${index + 1}. ${check.title}`, bold: true, size: 23 })],
                spacing: { before: 180, after: 120 },
                keepNext: true,
              }),
              table(check.rows),
            ]),
            ...(!summary.checks.length
              ? [
                  paragraph(
                    vi ? 'Chưa có kết quả đối chiếu chi tiết được công bố.' : 'No detailed public review records.',
                  ),
                ]
              : []),
            heading(vi ? '2. Thông tin doanh nghiệp tự khai' : '2. Seller declarations'),
            paragraph(
              vi
                ? 'Các nội dung sau chưa được xác minh riêng:'
                : 'The following details have not been independently verified:',
            ),
            ...summary.declarations.map(
              (text) => new Paragraph({ text, bullet: { level: 0 }, spacing: { after: 80 } }),
            ),
            heading(vi ? '3. Giới hạn xác minh & quyền riêng tư' : '3. Verification limitations & privacy'),
            paragraph(summary.disclaimer),
            paragraph(summary.privacy),
            paragraph(
              vi
                ? 'Bản tóm tắt phản ánh kết quả tại thời điểm tạo. Xem hồ sơ công khai để biết trạng thái hiện tại.'
                : 'This summary reflects the results at generation time. See the public profile for the current status.',
            ),
          ],
        },
      ],
    }),
  )
}
