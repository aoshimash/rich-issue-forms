// The form library's theme (decision 40). Every value refers to a design token
// of src/form-site.css, so the forms and this project's own pages share one
// set of colors, sizes, and type. Only the library's documented design tokens
// are set here, through its documented `applyTheme` method; a library upgrade
// that renames a token leaves that token at the library's default.
import type { ITheme } from "survey-core";

export const formTheme: ITheme = {
  themeName: "rich-issue-forms",
  colorPalette: "light",
  isPanelless: false,
  cssVariables: {
    // Type.
    "--sjs2-typography-font-family-text": "var(--rif-font)",
    "--sjs2-typography-font-size-default": "var(--rif-text-md)",
    "--sjs2-typography-font-size-component-page-title": "var(--rif-text-lg)",

    // The one accent, also for the library's derived shades.
    "--sjs2-color-project-brand-600": "var(--rif-accent)",
    "--sjs2-color-bg-brand-primary-dim": "var(--rif-accent-strong)",
    "--sjs2-color-fg-brand-primary": "var(--rif-accent)",
    "--sjs2-color-fg-brand-primary-dim": "var(--rif-accent-strong)",

    // Surfaces: the page behind the form, white cards and controls on it.
    "--sjs2-color-utility-surface-survey": "var(--rif-page)",
    "--sjs2-color-bg-basic-primary": "var(--rif-surface)",
    "--sjs2-color-bg-basic-secondary": "var(--rif-surface)",
    "--sjs2-color-bg-basic-primary-dim": "var(--rif-page)",

    // Text. The library's secondary and tertiary text are translucent by
    // default, which is below 4.5:1 on white.
    "--sjs2-color-fg-basic-primary": "var(--rif-text)",
    "--sjs2-color-fg-basic-secondary": "var(--rif-text-muted)",
    "--sjs2-color-fg-basic-tertiary": "var(--rif-text-muted)",

    // Borders: controls get a border of at least 3:1, cards a hairline.
    "--sjs2-color-border-basic-secondary": "var(--rif-control-border)",
    "--sjs2-color-component-panel-simple-default-border": "var(--rif-hairline)",
    "--sjs2-color-utility-shadow-surface-default": "var(--rif-hairline)",
    // Popups (the dropdown's list) get a border instead of a shadow.
    "--sjs2-border-effect-floating-default":
      "0px 0px 0px 1px var(--rif-control-border)",

    // Keyboard focus: the same 2px accent ring as this project's controls.
    // The library's default ring is a translucent light blue.
    "--sjs2-color-utility-a11y": "var(--rif-accent)",
    "--sjs2-border-width-a11y": "2px",

    // Read-only and disabled controls, and choices that cannot be selected:
    // a grey fill, as the read-only text on the completion outcome.
    "--sjs2-color-component-formbox-readonly-bg": "var(--rif-page)",
    "--sjs2-color-component-formbox-disabled-bg": "var(--rif-page)",
    "--sjs2-color-component-checkbox-false-readonly-bg": "var(--rif-page)",
    "--sjs2-color-component-checkbox-false-readonly-border":
      "var(--rif-hairline)",

    // Errors.
    "--sjs2-color-bg-alert-primary": "var(--rif-danger)",
    "--sjs2-color-fg-alert-primary": "var(--rif-danger)",
    "--sjs2-color-border-alert-primary": "var(--rif-danger)",
    "--sjs2-color-component-message-error-bg": "var(--rif-danger-tint)",
    "--sjs2-color-component-message-error-text": "var(--rif-text)",

    // Shape and spacing.
    "--sjs2-radius-form": "var(--rif-radius)",
    "--sjs2-radius-component-panel": "var(--rif-radius)",
    "--sjs2-radius-component-drop": "var(--rif-radius)",
    "--sjs2-radius-component-drop-item": "var(--rif-radius)",
    "--sjs2-layout-component-page-content-area-padding-horizontal": "0px",
    "--sjs2-layout-component-page-header-padding-horizontal": "0px",
    "--sjs2-layout-component-page-content-area-gap-vertical":
      "var(--rif-space-4)",
    "--sjs2-layout-component-survey-footer-padding-horizontal": "0px",
    "--sjs2-layout-component-survey-box-gap-vertical": "var(--rif-space-4)",
    "--sjs2-layout-component-page-box-gap-vertical": "var(--rif-space-3)",
    "--sjs2-layout-component-panel-simple-content-area-padding-horizontal":
      "var(--rif-space-5)",
    "--sjs2-layout-component-panel-simple-content-area-padding-top":
      "var(--rif-space-4)",
    "--sjs2-layout-component-panel-simple-content-area-padding-bottom":
      "var(--rif-space-5)",
  },
};
