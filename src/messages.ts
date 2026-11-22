// The form site's own texts shown after completion. A form's display locale
// comes from its definition, so a locale without texts here falls back by
// base language, then to English.
import { type LocalizableString, localize } from "./locale";

const MESSAGES = {
  opened: {
    default:
      "The new-issue page opens in a new tab. Review the issue there and create it.",
    ja: "Issue の作成ページが新しいタブで開きます。内容を確認して Issue を作成してください。",
  },
  tooLong: {
    default:
      "The issue body is too long to fill in automatically. The new-issue page opens in a new tab with the title only: paste the body below into its body field.",
    ja: "Issue の本文が長いため、自動では入力できません。Issue の作成ページはタイトルだけが入った状態で新しいタブで開きます。下の本文を本文欄に貼り付けてください。",
  },
  copied: {
    default: "The body is on your clipboard.",
    ja: "本文をクリップボードにコピーしました。",
  },
  notCopied: {
    default:
      "The body could not be put on your clipboard. Select it below and copy it.",
    ja: "本文をクリップボードにコピーできませんでした。下の本文を選択してコピーしてください。",
  },
  openPage: {
    default: "Open the new-issue page",
    ja: "Issue の作成ページを開く",
  },
  copy: {
    default: "Copy the body",
    ja: "本文をコピー",
  },
  body: {
    default: "Issue body",
    ja: "Issue の本文",
  },
  failed: {
    default:
      "The issue could not be written. This is a fault of the form site, not of your input. Please report it with the message below.",
    ja: "Issue を作成できませんでした。入力内容ではなくフォームサイトの不具合です。下のメッセージを添えて報告してください。",
  },
} satisfies Record<string, LocalizableString>;

export type MessageKey = keyof typeof MESSAGES;

export function message(key: MessageKey, locale: string): string {
  return localize(MESSAGES[key], locale, "en");
}
