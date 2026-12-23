// The texts of what the local preview adds to a page. Apart from src/messages.ts
// so that a deployed form site does not carry them.
import { type LocalizableString, localize } from "./locale";

const MESSAGES = {
  menuMap: { default: "Menu map", ja: "メニューの全体図" },
  menuMapIntro: {
    default: "Every page and form of the form site. Select one to open it.",
    ja: "フォームサイトのすべてのページとフォームです。選ぶと開きます。",
  },
  alsoIn: { default: "Also in:", ja: "ここからも開けます:" },
  unlisted: {
    default: "Forms that are not in the menu",
    ja: "メニューにないフォーム",
  },
  startCommenting: { default: "Comment", ja: "コメントする" },
  stopCommenting: { default: "Stop commenting", ja: "コメントを終える" },
  howToComment: {
    default: "Select the part you want to change.",
    ja: "直したいところを選んでください。",
  },
  comment: { default: "What should change?", ja: "どう直しますか？" },
  send: { default: "Send", ja: "送る" },
  cancel: { default: "Cancel", ja: "やめる" },
  sent: {
    default: "Sent. Tell your agent to read the comments.",
    ja: "送りました。エージェントに、コメントを読むよう伝えてください。",
  },
  notSent: {
    default: "Not sent. Is the preview still running?",
    ja: "送れませんでした。プレビューが動いているか確認してください。",
  },
  newIssue: {
    default: "The issue this form writes",
    ja: "このフォームが作る Issue",
  },
  newIssueIntro: {
    default:
      "On a real form site, GitHub's new-issue page opens here with this title and text, and the requester creates the issue there. Nothing has been sent.",
    ja: "実際のフォームサイトでは、ここで GitHub の Issue 作成ページが、このタイトルと本文が入った状態で開き、依頼者がそこで Issue を作成します。どこにも送信されていません。",
  },
  issueTitle: { default: "Title", ja: "タイトル" },
  issueBody: { default: "Text", ja: "本文" },
  pasteBody: {
    default: "The issue is too long for a URL. Paste the text here.",
    ja: "Issue が長く URL に入りません。ここに本文を貼り付けてください。",
  },
  changed: { default: "Changed", ja: "変更" },
  added: { default: "New", ja: "追加" },
} satisfies Record<string, LocalizableString>;

export type PreviewMessageKey = keyof typeof MESSAGES;

export function previewMessage(key: PreviewMessageKey, locale: string): string {
  return localize(MESSAGES[key], locale, "en");
}
