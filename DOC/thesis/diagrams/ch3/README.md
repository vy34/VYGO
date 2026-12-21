# Chapter 3 diagrams

The current chapter uses 37 monochrome diagrams. Section 3.2 has one overall
use case diagram and 13 detailed diagrams. Each use case diagram has a separate
PlantUML source, SVG and PNG with the same filename stem. The use case sources
share `use-case-style.puml`. [Section 3.2 in Word](../../03.2-Use-Case-Diagrams-and-Specifications-By-Diagram.docx)
embeds the PNGs and places the specifications below their corresponding diagrams.

| Figure | Use case diagram | Files |
|---|---|---|
| 3.1 | Overall | [PUML](fig-3-01-use-case-overall.puml) · [SVG](fig-3-01-use-case-overall.svg) · [PNG](fig-3-01-use-case-overall.png) |
| 3.2 | Accounts and personal workspace | [PUML](fig-3-02-use-case-accounts.puml) · [SVG](fig-3-02-use-case-accounts.svg) · [PNG](fig-3-02-use-case-accounts.png) |
| 3.3a | Public marketplace | [PUML](fig-3-03-use-case-marketplace.puml) · [SVG](fig-3-03-use-case-marketplace.svg) · [PNG](fig-3-03-use-case-marketplace.png) |
| 3.3b | Catalogue and membership | [PUML](fig-3-03b-use-case-catalogue.puml) · [SVG](fig-3-03b-use-case-catalogue.svg) · [PNG](fig-3-03b-use-case-catalogue.png) |
| 3.4a | Onboarding and L1/L2 verification | [PUML](fig-3-04-use-case-verification.puml) · [SVG](fig-3-04-use-case-verification.svg) · [PNG](fig-3-04-use-case-verification.png) |
| 3.4b | L3 applications and grants | [PUML](fig-3-04b-use-case-l3.puml) · [SVG](fig-3-04b-use-case-l3.svg) · [PNG](fig-3-04b-use-case-l3.png) |
| 3.5a | Supplier matching and sourcing | [PUML](fig-3-05-use-case-sourcing.puml) · [SVG](fig-3-05-use-case-sourcing.svg) · [PNG](fig-3-05-use-case-sourcing.png) |
| 3.5b | RFQs and partner messaging | [PUML](fig-3-05b-use-case-rfqs-messaging.puml) · [SVG](fig-3-05b-use-case-rfqs-messaging.svg) · [PNG](fig-3-05b-use-case-rfqs-messaging.png) |
| 3.6a | Quotations, contracts and orders | [PUML](fig-3-06-use-case-quote-order.puml) · [SVG](fig-3-06-use-case-quote-order.svg) · [PNG](fig-3-06-use-case-quote-order.png) |
| 3.6b | Sales records and Seller team | [PUML](fig-3-06b-use-case-sales-workspace.puml) · [SVG](fig-3-06b-use-case-sales-workspace.svg) · [PNG](fig-3-06b-use-case-sales-workspace.png) |
| 3.7a | Payments and instalments | [PUML](fig-3-07-use-case-fulfilment.puml) · [SVG](fig-3-07-use-case-fulfilment.svg) · [PNG](fig-3-07-use-case-fulfilment.png) |
| 3.7b | Delivery and settlement | [PUML](fig-3-07b-use-case-delivery-settlement.puml) · [SVG](fig-3-07b-use-case-delivery-settlement.svg) · [PNG](fig-3-07b-use-case-delivery-settlement.png) |
| 3.8a | Commission and bank accounts | [PUML](fig-3-08-use-case-administration.puml) · [SVG](fig-3-08-use-case-administration.svg) · [PNG](fig-3-08-use-case-administration.png) |
| 3.8b | Marketplace oversight | [PUML](fig-3-08b-use-case-oversight.puml) · [SVG](fig-3-08b-use-case-oversight.svg) · [PNG](fig-3-08b-use-case-oversight.png) |

Run from the repository root with Java, PlantUML and Graphviz available. Set
`$plantUmlJar` to the local PlantUML JAR path and set `GRAPHVIZ_DOT` if
Graphviz is outside the command search path.

```powershell
$chapterDiagrams = 'DOC/thesis/diagrams/ch3'
$useCaseSources = @(Get-ChildItem $chapterDiagrams -Filter 'fig-3-*-use-case-*.puml' -File |
    ForEach-Object FullName)
$sourceNames = @(
    '02-activities.puml', '03-classes.puml',
    '04-sequences.puml', '05-architecture-erd.puml',
    '06-core-components.puml', '07-security.puml'
)
$otherSources = @($sourceNames | ForEach-Object { Join-Path $chapterDiagrams $_ })
java -jar $plantUmlJar -charset UTF-8 -failfast2 -tpng @useCaseSources @otherSources
if ($LASTEXITCODE) { throw 'PlantUML rendering failed.' }
java -jar $plantUmlJar -charset UTF-8 -failfast2 -tsvg @useCaseSources
if ($LASTEXITCODE) { throw 'PlantUML SVG rendering failed.' }
python -I -B DOC/thesis/tools/build_ch3.py
```

| Figures | UML type |
|---|---|
| 3.9 | Overall domain class model |
| 3.10–3.12 | Detailed class views |
| 3.13–3.18 | Activities |
| 3.19–3.24 | Sequences, in the same workflow order as the activities |
| 3.25–3.26 | Architecture and persistence |
| 3.27–3.30 | Core components and algorithms |
| 3.31 | Security controls |

`render_core.py`, the earlier PlantUML files and images outside the current
Markdown figure references are material from previous editions.

`previous-edition/` contains the v1.16 use case materials and the v1.17 combined source.
