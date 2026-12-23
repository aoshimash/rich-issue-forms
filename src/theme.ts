// The form library's theme (decision 40). Every value refers to a design token
// of src/form-site.css, so the forms and this project's own pages share one
// set of colors, sizes, and type. Only the library's documented design tokens
// are set here, through its documented `applyTheme` method; a library upgrade
// that renames a token leaves that token at the library's default.
import type { ITheme } from "survey-core";

export const formTheme: ITheme = {
  themeName: "rich-issue-forms",
  colorPalette: "light",
  // Fields stacked on the page without a card around each, as on GitHub's
  // new-issue form.
  isPanelless: true,
  cssVariables: {
    // Type.
    "--sjs2-typography-font-family-text": "var(--rif-font)",
    "--sjs2-typography-font-size-default": "var(--rif-text-md)",
    "--sjs2-typography-line-height-default": "var(--rif-line)",
    "--sjs2-typography-font-size-component-page-title": "var(--rif-text-lg)",
    "--sjs2-typography-line-height-component-page-title": "1.4",
    "--sjs2-typography-font-size-component-input-content":
      "var(--rif-text-control)",
    "--sjs2-typography-font-size-component-label-content":
      "var(--rif-text-control)",

    // The one accent, also for the library's derived shades.
    "--sjs2-color-project-brand-600": "var(--rif-accent)",
    "--sjs2-color-bg-brand-primary-dim": "var(--rif-accent-strong)",
    "--sjs2-color-fg-brand-primary": "var(--rif-accent)",
    "--sjs2-color-fg-brand-primary-dim": "var(--rif-accent-strong)",

    // Surfaces: white behind the form, as the page around it.
    "--sjs2-color-utility-surface-survey": "var(--rif-surface)",
    "--sjs2-color-bg-basic-primary": "var(--rif-surface)",
    "--sjs2-color-bg-basic-secondary": "var(--rif-surface)",
    "--sjs2-color-bg-basic-primary-dim": "var(--rif-page)",

    // Text. The library's secondary and tertiary text are translucent by
    // default, which is below 4.5:1 on white.
    "--sjs2-color-fg-basic-primary": "var(--rif-text)",
    "--sjs2-color-fg-basic-secondary": "var(--rif-text-muted)",
    "--sjs2-color-fg-basic-tertiary": "var(--rif-text-muted)",

    // Borders: controls get a border of at least 3:1.
    "--sjs2-color-border-basic-secondary": "var(--rif-control-border)",
    // Popups (the dropdown's list) float above the form.
    "--sjs2-border-effect-floating-default": "var(--rif-shadow-popup)",

    // Keyboard focus: the same 2px accent ring as this project's controls.
    // The library's default ring is a translucent light blue.
    "--sjs2-color-utility-a11y": "var(--rif-accent)",
    "--sjs2-border-width-a11y": "2px",

    // Read-only and disabled controls, and choices that cannot be selected:
    // a darker grey fill than an editable control's.
    "--sjs2-color-component-formbox-readonly-bg": "var(--rif-fill-disabled)",
    "--sjs2-color-component-formbox-disabled-bg": "var(--rif-fill-disabled)",
    "--sjs2-color-component-checkbox-false-readonly-bg":
      "var(--rif-fill-disabled)",
    "--sjs2-color-component-checkbox-false-readonly-border":
      "var(--rif-hairline)",
    "--sjs2-color-component-radio-false-readonly-bg":
      "var(--rif-fill-disabled)",
    "--sjs2-color-component-radio-false-readonly-border": "var(--rif-hairline)",

    // Errors.
    "--sjs2-color-bg-alert-primary": "var(--rif-danger)",
    "--sjs2-color-fg-alert-primary": "var(--rif-danger)",
    "--sjs2-color-border-alert-primary": "var(--rif-danger)",
    // An error is red text with the library's icon below the field, without
    // a filled box.
    "--sjs2-color-component-message-error-bg": "transparent",
    "--sjs2-color-component-message-error-text": "var(--rif-danger)",
    "--sjs2-layout-component-message-box-padding-horizontal": "0px",
    "--sjs2-layout-component-message-box-padding-vertical": "0px",

    // Controls: white, as tall as this project's buttons.
    "--sjs2-color-component-formbox-default-bg": "var(--rif-surface)",
    "--sjs2-color-component-formbox-hovered-bg": "var(--rif-surface)",
    "--sjs2-color-component-formbox-hovered-border": "var(--rif-text-muted)",
    "--sjs2-color-component-formbox-invalid-bg": "var(--rif-surface)",
    "--sjs2-color-component-formbox-focused-bg": "var(--rif-surface)",
    "--sjs2-size-component-checkbox-box": "1.125rem",
    "--sjs2-size-component-radio-box": "1.125rem",
    "--sjs2-layout-component-input-medium-content-padding-vertical":
      "var(--rif-control-padding-y)",
    "--sjs2-layout-component-input-medium-content-padding-horizontal":
      "var(--rif-space-3)",
    // Checkbox and radio rows, and the dropdown's list items, about as
    // tall as a control.
    "--sjs2-layout-component-labeled-group-box-padding-vertical":
      "var(--rif-space-1)",
    "--sjs2-layout-component-labeled-group-box-gap-vertical":
      "var(--rif-space-2)",
    "--sjs2-layout-component-drop-item-box-padding-vertical":
      "var(--rif-control-padding-y)",
    // The dropdown's frame adds no padding, and its chevron button is no
    // taller than the control.
    "--sjs2-layout-component-formbox-medium-padding-vertical": "0px",
    "--sjs2-layout-component-action-small-box-padding-vertical":
      "var(--rif-control-padding-y)",

    // Shape and spacing.
    "--sjs2-radius-form": "var(--rif-radius)",
    "--sjs2-radius-component-checkbox": "4px",
    "--sjs2-radius-component-panel": "var(--rif-radius)",
    "--sjs2-radius-component-drop": "var(--rif-radius)",
    "--sjs2-radius-component-drop-item": "var(--rif-radius)",
    "--sjs2-layout-component-page-content-area-padding-horizontal": "0px",
    "--sjs2-layout-component-page-header-padding-horizontal": "0px",
    "--sjs2-layout-component-page-content-area-gap-vertical":
      "var(--rif-space-5)",
    "--sjs2-layout-component-question-box-gap-vertical": "var(--rif-space-2)",
    // Between a control and its error message.
    "--sjs2-layout-component-panel-simple-box-gap-vertical":
      "var(--rif-space-1)",
    "--sjs2-layout-component-survey-footer-padding-horizontal": "0px",
    "--sjs2-layout-component-survey-box-gap-vertical": "var(--rif-space-6)",
    "--sjs2-layout-component-page-box-gap-vertical": "var(--rif-space-4)",
  },
};
