# Frontend UI conventions

Follow the user's shared form-width requirement documented in [form guidelines](../DOC/design/form-guidelines.md): use the same width tokens for the same data type across forms. Set `data-field-size` to `text` (480px), `standard` (320px), `code` (240px for tax IDs, PUC/PHC and certificate numbers), or `short` (160px for numeric values and dates). Clamp to available space only when necessary; do not stretch controls to fill a wider form. Row placement and control width are independent.

Keep the established pale green surfaces, compact spacing, and desktop label-left / underline-control layout for onboarding. Preserve the user's existing requested layout when refining screens.
