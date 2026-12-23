// The form site's own texts: the name of the breadcrumb trail, those shown
// after completion, and the messages of JSON Schema rules that have no text of
// the form's (docs/json-schema.md). A form's display locale comes from its
// definition, so a locale without texts here falls back by base language, then
// to English.
import { baseLanguage, type LocalizableString, localize } from "./locale";

const MESSAGES = {
  opened: {
    default:
      "The new-issue page opens in a new tab. Review the issue there and create it.",
    ja: "Issue の作成ページが新しいタブで開きます。内容を確認して Issue を作成してください。",
  },
  // Shown before the new-issue page is opened, when the requester has to paste.
  pasteTitle: {
    default: "Next, paste the issue body on GitHub",
    ja: "次に、GitHub で本文を貼り付けます",
  },
  paste: {
    default:
      "The issue body is too long to fill in automatically. Open the new-issue page, select its body field, and paste (Ctrl+V, or ⌘V on a Mac).",
    ja: "Issue の本文が長いため、自動では入力できません。Issue の作成ページを開き、本文欄を選んで貼り付けてください（Ctrl+V、Mac では ⌘V）。",
  },
  openToPaste: {
    default: "Open the new-issue page",
    ja: "Issue の作成ページを開く",
  },
  tooLong: {
    default:
      "The issue body is not filled in automatically: paste it into the body field of the new-issue page.",
    ja: "Issue の本文は自動では入力されません。Issue の作成ページの本文欄に貼り付けてください。",
  },
  titleTooLong: {
    default:
      "The title is too long to fill in automatically as well: copy it into the title field of the new-issue page.",
    ja: "タイトルも長いため、自動では入力できません。Issue の作成ページのタイトル欄にコピーしてください。",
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
    default: "Open the new-issue page again",
    ja: "Issue の作成ページをもう一度開く",
  },
  copy: {
    default: "Copy the body",
    ja: "本文をコピー",
  },
  body: {
    default: "Issue body",
    ja: "Issue の本文",
  },
  title: {
    default: "Issue title",
    ja: "Issue のタイトル",
  },
  copyTitle: {
    default: "Copy the title",
    ja: "タイトルをコピー",
  },
  unencodable: {
    default:
      "Your input contains a character that cannot be sent, such as a broken emoji. Remove characters that do not display correctly, then complete the form again.",
    ja: "送信できない文字（崩れた絵文字など）が入力に含まれています。正しく表示されない文字を削除してから、もう一度完了してください。",
  },
  failed: {
    default:
      "The issue could not be written. This is a fault of the form site, not of your input. Please report it with the message below.",
    ja: "Issue を作成できませんでした。入力内容ではなくフォームサイトの不具合です。下のメッセージを添えて報告してください。",
  },
  checkFault: {
    default:
      "This field could not be checked. This is a fault of the form, not of your input. Please report it to the form's maintainers.",
    ja: "この項目を検証できませんでした。入力内容ではなくフォームの不具合です。フォームの管理者に報告してください。",
  },
  loadFailed: {
    default:
      "This form could not be loaded. This is a fault of the form site. Please report it with the message below.",
    ja: "フォームを読み込めませんでした。フォームサイトの不具合です。下のメッセージを添えて報告してください。",
  },
  noChange: {
    default:
      "The form was not completed, because no value was changed. Change at least one value, then complete the form.",
    ja: "変更された項目がなかったため、完了しませんでした。1 つ以上の値を変更してから完了してください。",
  },
  otherSeparator: {
    default:
      "Write one entry on one line, without a comma followed by a space.",
    ja: "1 つの項目を 1 行で書いてください。カンマの後に空白は入れられません。",
  },
  otherUnavailable: {
    default: "This choice is not available with your other answers.",
    ja: "この選択肢は、ほかの回答との組み合わせでは選べません。",
  },
  selectOrType: {
    default: "Select, or type your own...",
    ja: "選択するか、入力してください",
  },
  // `{0}` is the form library's placeholder for the text.
  addEntry: {
    default: "Add “{0}”",
    ja: "「{0}」を追加",
  },
  typeEntry: {
    default: "Type an entry to add it...",
    ja: "1 件ずつ入力して追加",
  },
  changedFrom: {
    default: "Changed from: {value}",
    ja: "変更前: {value}",
  },
  undo: {
    default: "Undo",
    ja: "元に戻す",
  },
  emptyValue: {
    default: "(empty)",
    ja: "（空）",
  },
  unavailable: {
    default: "Current value, which cannot be selected: {value}",
    ja: "現在の値（選択できません）: {value}",
  },
  handoverTitle: {
    default: "Once the issue is created on GitHub, you can close this page",
    ja: "GitHub で作成を済ませたら、このページは閉じて大丈夫です",
  },
  notCreated: {
    default:
      "If you have not created the issue yet, you can open the new-issue page again or edit your answers.",
    ja: "Issue をまだ作成していない場合は、作成ページをもう一度開くか、入力内容を修正できます。",
  },
  edit: {
    default: "Edit your answers",
    ja: "入力内容を修正",
  },
  restored: {
    default: "Your earlier input is still here.",
    ja: "前回の入力内容が残っています。",
  },
  startOver: {
    default: "Clear it and start over",
    ja: "消して最初から入力",
  },
  // Above and below the form's own text on what to attach (`attachments`).
  attach: {
    default: "You attach files on GitHub",
    ja: "ファイルは GitHub の画面で添付します",
  },
  howToAttach: {
    default:
      "On the new-issue page, drag them to the end of the issue body, or paste them there.",
    ja: "Issue の作成ページで、本文のいちばん下にドラッグするか、貼り付けてください。",
  },
  // The accessible name of a form's steps, and the steps that no page names.
  steps: {
    default: "Steps",
    ja: "手順",
  },
  step: {
    default: "Step {number}",
    ja: "ステップ {number}",
  },
  fillIn: {
    default: "Fill in the form",
    ja: "フォームに入力",
  },
  createIssue: {
    default: "Create the issue on GitHub",
    ja: "GitHub で Issue を作成",
  },
  // The button that completes a form.
  complete: {
    default: "Continue to GitHub",
    ja: "GitHub へ進む",
  },
  // The accessible name of the breadcrumb trail.
  trail: {
    default: "Breadcrumb",
    ja: "パンくずリスト",
  },
  schemaPattern: {
    default: "The value is not in the expected format.",
    ja: "入力の形式が正しくありません。",
  },
  schemaLength: {
    default: "Enter {min} to {max} characters.",
    ja: "{min}〜{max} 文字で入力してください。",
  },
  schemaMinLength: {
    default: "Enter at least {min} characters.",
    ja: "{min} 文字以上で入力してください。",
  },
  schemaMaxLength: {
    default: "Enter at most {max} characters.",
    ja: "{max} 文字以内で入力してください。",
  },
} satisfies Record<string, LocalizableString>;

export type MessageKey = keyof typeof MESSAGES;

export function message(key: MessageKey, locale: string): string {
  return localize(MESSAGES[key], locale, "en");
}

// Whether the texts above exist in the locale's language, so that they are not
// mixed with the library's texts in a language they do not have.
export function hasMessages(locale: string): boolean {
  return ["en", "ja"].includes(baseLanguage(locale));
}
