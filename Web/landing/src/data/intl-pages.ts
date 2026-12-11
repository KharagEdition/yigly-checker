// Landing pages in Japanese, Simplified Chinese, Traditional Chinese and Korean (/ja, /zh-cn, /zh-tw,
// /ko). People in those countries search for Tibetan tools in their own language (チベット語 キーボード,
// 藏文输入法, 藏文翻譯, 티베트어 키보드 …); the rest of the site is English (+ a Tibetan interface switch),
// so these pages are the only ones those searches can find.
//
// Four pages per language, all from this file and one template (src/components/intl/IntlPageView.tsx):
// the home page, the Tibetan keyboard, the translator (with the working free try, both directions)
// and the grammar checker (free try). Rules (docs/seo/PLAN.md): every claim true of the product as it
// ships, no invented numbers, the translator is labelled Beta. The copy was written by an AI and
// needs a native speaker's review per language before it is relied on.
//
// hreflang: every page lists the same page in the other three languages and its English equivalent
// (+ x-default → English). English pages can emit the same set with `intlLanguagesForEnglishPath`.

import type { MetadataRoute } from "next";
import type { FaqItem } from "./faq";
import { absoluteUrl } from "@/lib/site";

export const INTL_LOCALES = ["ja", "zh-cn", "zh-tw", "ko"] as const;
export type IntlLocale = (typeof INTL_LOCALES)[number];

/** "" is the language's home page (/ja); the others are /<locale>/<kind>. */
export const INTL_PAGE_KINDS = ["", "tibetan-keyboard", "tibetan-translator", "tibetan-grammar-checker"] as const;
export type IntlPageKind = (typeof INTL_PAGE_KINDS)[number];
/** The kinds below the language's home page (the /<locale>/[page] route). */
export const INTL_SUB_PAGES = INTL_PAGE_KINDS.filter((k): k is Exclude<IntlPageKind, ""> => k !== "");

/**
 * The English page each kind matches, for hreflang "en" and "x-default". `null` while there is no
 * English page: /tibetan-keyboard is planned (docs/seo/PLAN.md, next steps 6) but not built, and
 * hreflang must never point at a 404. Set it when that page ships, and wire the English side.
 */
const ENGLISH_EQUIVALENT: Record<Exclude<IntlPageKind, "tibetan-translator">, string | null> = {
  "": "/",
  "tibetan-keyboard": null,
  "tibetan-grammar-checker": "/tibetan-grammar-checker",
};

export interface IntlPage {
  /** Short name for breadcrumbs and links. */
  name: string;
  /** <title> without the " | Yigly Checker" suffix. */
  metaTitle: string;
  metaDescription: string;
  h1: string;
  intro: string;
  highlights: { title: string; text: string }[];
  steps?: string[];
  faqs: FaqItem[];
  /** The searches this page is written for (documentation and tests; not rendered). */
  targets: string[];
}

export interface IntlLocaleContent {
  locale: IntlLocale;
  /** lang attribute of the page and hreflang key (BCP 47). */
  lang: string;
  /** Open Graph locale. */
  ogLocale: string;
  /** The language's own name, for the language links. */
  nativeName: string;
  /** The language value sent to the translator API (backend/src/utils/language-names.ts). */
  apiLanguage: string;
  /**
   * Font stack for the page: the site's Latin fonts, then the system CJK / Hangul fonts of each
   * platform (no web font is downloaded), then the Tibetan font for Tibetan examples.
   */
  fontFamily: string;
  ui: {
    home: string;
    breadcrumb: string;
    features: string;
    steps: string;
    examples: string;
    faq: string;
    tryIt: string;
    morePages: string;
    otherLanguages: string;
    beta: string;
    swap: string;
    toTibetan: string;
    fromTibetan: string;
    getOnPlay: string;
    iphoneSoon: string;
    openEditor: string;
    /** The free-try buttons are labelled in English or Tibetan (the site's interface languages). */
    widgetNote: string;
    placeholderToTibetan: string;
    placeholderFromTibetan: string;
    placeholderGrammar: string;
    /** Example sentence in this language for the translator. */
    sample: string;
    ctaTitle: string;
    ctaBody: string;
    /** Labels of the two Tibetan grammar examples (missing ergative particle, missing tsheg). */
    exampleErgative: string;
    exampleTsheg: string;
  };
  pages: Record<IntlPageKind, IntlPage>;
}

const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial';
const TAIL = "var(--font-tibetan), sans-serif";

/** Tibetan text used in the widgets and examples (same sentences as the English tool pages). */
export const TIBETAN_TRANSLATE_SAMPLE = "བཀྲ་ཤིས་བདེ་ལེགས། ཐུགས་རྗེ་ཆེ།";
export const TIBETAN_GRAMMAR_SAMPLE = "ང་ཡིག་ཆ་ཞིག་བྲིས་སོང་། བོདཡིག་སློབ་ཀྱི་ཡོད།";
export const TIBETAN_EXAMPLES = {
  ergative: { before: "ང་ཡིག་ཆ་ཞིག་བྲིས་སོང་།", after: "ངས་ཡིག་ཆ་ཞིག་བྲིས་སོང་།" },
  tsheg: { before: "བོདཡིག་སློབ་ཀྱི་ཡོད།", after: "བོད་ཡིག་སློབ་ཀྱི་ཡོད།" },
};

const JA: IntlLocaleContent = {
  locale: "ja",
  lang: "ja",
  ogLocale: "ja_JP",
  nativeName: "日本語",
  apiLanguage: "japanese",
  fontFamily: `${SANS}, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, "Noto Sans JP", "Noto Sans CJK JP", ${TAIL}`,
  ui: {
    home: "ホーム",
    breadcrumb: "パンくずリスト",
    features: "できること",
    steps: "使い方",
    examples: "例",
    faq: "よくある質問",
    tryIt: "無料で試す",
    morePages: "ほかのページ",
    otherLanguages: "ほかの言語",
    beta: "ベータ版",
    swap: "翻訳の向きを入れ替える",
    toTibetan: "日本語 → チベット語",
    fromTibetan: "チベット語 → 日本語",
    getOnPlay: "Google Play で入手（Android）",
    iphoneSoon: "iPhone 版は準備中です。",
    openEditor: "Web エディターを開く",
    widgetNote: "ボタンの表示は英語またはチベット語です。",
    placeholderToTibetan: "チベット語に翻訳したい日本語を入力してください…",
    placeholderFromTibetan: "日本語に翻訳したいチベット語を貼り付けてください…",
    placeholderGrammar: "チェックしたいチベット語を入力または貼り付けてください…",
    sample: "こんにちは。今日はいい天気ですね。",
    ctaTitle: "ブラウザーでも Android でも",
    ctaBody: "無料プランでサインインすると、Web エディターと Android アプリでより長い文章を扱えます。",
    exampleErgative: "能格助詞の抜け",
    exampleTsheg: "ツェク（་）の抜け",
  },
  pages: {
    "": {
      name: "Yigly Checker",
      metaTitle: "チベット語の文法チェック・翻訳・キーボード",
      metaDescription:
        "Yigly Checker はチベット語の文章作成を助ける AI ツールです。文法・つづりのチェック、日本語とチベット語の翻訳（ベータ版）、Android 用チベット語キーボードを無料で試せます。",
      h1: "チベット語を書く人のための AI アシスタント",
      intro:
        "Yigly Checker は、チベット語（བོད་ཡིག）の文章を書くための AI ツールです。チベット語の文法とつづりをチェックし、日本語とチベット語の間で翻訳します。Android ではチベット語キーボードとしても使えます。",
      highlights: [
        { title: "文法・つづりのチェック", text: "音節を区切るツェク（་）や文末のシェ（།）の抜け、助詞の誤りなどを見つけ、直した文を示します。" },
        { title: "日本語 ⇄ チベット語の翻訳（ベータ版）", text: "短い文なら、サインインせずにこのサイトで翻訳できます。" },
        { title: "チベット語キーボード", text: "Android で、チベット文字、ワイリー方式（ローマ字）、英語を入力できます。" },
        { title: "Web と Android", text: "ブラウザーの Web エディターと Android アプリで使えます。無料プランがあります。" },
      ],
      faqs: [
        { question: "Yigly Checker とは何ですか？", answer: "チベット語と英語の文章作成を助ける AI ツールです。Kharag Edition が開発しています。" },
        {
          question: "無料で使えますか？",
          answer: "はい。このサイトの各ページでは、短い文をサインインなしで何回か試せます。サインインすると、無料プランで毎日一定の量まで Web エディターと Android アプリを使えます。",
        },
        {
          question: "画面は日本語で表示されますか？",
          answer: "このページは日本語ですが、アプリと Web エディターの画面は英語とチベット語です。翻訳は日本語とチベット語の間でも使えます。",
        },
        { question: "iPhone で使えますか？", answer: "iPhone 版は準備中です。今はブラウザーの Web エディターと Android アプリで使えます。" },
      ],
      targets: ["Yigly Checker", "チベット語 ツール", "チベット語 アプリ", "チベット語 文章"],
    },
    "tibetan-keyboard": {
      name: "チベット語キーボード",
      metaTitle: "チベット語キーボード（Android）ワイリー入力対応",
      metaDescription:
        "Android 用のチベット語キーボード。チベット文字の標準配列、ワイリー方式（ローマ字）での入力、英語入力に対応し、入力候補と AI チェックも使えます。iPhone 版は準備中です。",
      h1: "チベット語キーボード",
      intro:
        "Yigly Checker の Android アプリには、チベット語キーボードが入っています。チベット文字は標準配列でも、ワイリー方式（ローマ字）でも入力できます。英語の配列にもすぐに切り替えられます。",
      highlights: [
        { title: "チベット語の標準配列", text: "Windows の「Tibetan (PRC)」配列にならった並びです。重ね字（下に付く文字）を入力するキーもあります。" },
        { title: "ワイリー方式で入力", text: "ローマ字で「bkra shis」と打つと、チベット文字の「བཀྲ་ཤིས」になります。入力中はプレビューが表示されます。" },
        { title: "英語の配列と入力候補", text: "英語の配列に切り替えられます。チベット語でも英語でも入力候補が表示されます。" },
        { title: "AI ボタン", text: "候補バーのボタンから、入力中の文をチェック・書き換え・翻訳できます。ボタンを押すまで何も送信しません。" },
      ],
      steps: [
        "Google Play から Yigly Checker をインストールします。",
        "アプリの案内に従って、端末の設定でキーボードを有効にします。",
        "入力欄で Yigly のキーボードに切り替え、チベット語・ワイリー・英語から選びます。",
      ],
      faqs: [
        { question: "iPhone で使えますか？", answer: "iPhone 版のキーボードは準備中です。それまではブラウザーの Web エディターをご利用ください。" },
        {
          question: "ワイリー方式とは何ですか？",
          answer: "チベット文字をローマ字で書き表す方式です。チベット文字の配列を覚えていなくても、ローマ字でチベット語を入力できます。",
        },
        { question: "無料ですか？", answer: "キーボードでの入力は無料です。AI によるチェックや翻訳は、プランごとの利用量の範囲で使えます。" },
        {
          question: "入力した内容は送信されますか？",
          answer: "文字の入力と入力候補は端末の中で処理されます。文章が Yigly のサーバーに送られるのは、AI のチェック・書き換え・翻訳を使ったときだけです。パスワード欄では AI 機能は使えません。",
        },
      ],
      targets: ["チベット語 キーボード", "チベット語 入力", "チベット文字 入力 Android", "ワイリー 入力"],
    },
    "tibetan-translator": {
      name: "日本語 ⇄ チベット語 翻訳",
      metaTitle: "日本語⇄チベット語 翻訳（無料・ベータ版）",
      metaDescription:
        "日本語をチベット語に、チベット語を日本語に無料で翻訳できます。短い文ならサインイン不要で、訳文はチベット文字で表示されます。AI 翻訳のベータ版です。",
      h1: "日本語 ⇄ チベット語 翻訳",
      intro:
        "日本語の文を入力するとチベット文字の訳文を、チベット語を貼り付けると日本語の訳文を返します。矢印のボタンで翻訳の向きを入れ替えられます。この翻訳機能はベータ版です。",
      highlights: [
        { title: "両方向に翻訳", text: "日本語からチベット語へ、チベット語から日本語への両方に対応しています。" },
        { title: "チベット文字で表示", text: "訳文はワイリー方式ではなくチベット文字（བོད་ཡིག）で表示されるので、そのままコピーできます。" },
        { title: "ベータ版です", text: "AI による翻訳です。大切な文書、人名、経典などは、チベット語に詳しい人に確認してもらってください。" },
        { title: "長い文は Web エディターで", text: "このページでは 300 文字までです。サインインすると、もっと長い文を 90 以上の言語との間で翻訳できます。" },
      ],
      steps: ["翻訳の向きを選びます。", "文を入力または貼り付けて、翻訳ボタン（Translate）を押します。", "訳文をコピーします。"],
      faqs: [
        { question: "無料ですか？", answer: "はい。このページでは、短い文をサインインなしで 1 日に何回か翻訳できます。" },
        {
          question: "翻訳の精度はどのくらいですか？",
          answer: "わかりやすい日常の文で最もよく働きます。チベット語の AI 翻訳はまだ発展途上のため、ベータ版としています。大切な内容は専門家に確認してもらってください。",
        },
        { question: "何文字まで翻訳できますか？", answer: "このページでは 300 文字までです。" },
        { question: "チベット文字はどうやって入力しますか？", answer: "Android では、Yigly のチベット語キーボードでチベット文字やワイリー方式で入力できます。" },
      ],
      targets: ["チベット語 翻訳", "日本語 チベット語 翻訳", "チベット語 翻訳 無料", "チベット文字 翻訳"],
    },
    "tibetan-grammar-checker": {
      name: "チベット語 文法チェック",
      metaTitle: "チベット語 文法チェック・スペルチェック（無料）",
      metaDescription:
        "チベット語の文法とつづりを無料でチェック。ツェク（་）やシェ（།）の抜け、助詞の誤りを見つけ、直した文を表示します。短い文ならサインイン不要です。",
      h1: "チベット語の文法・スペルチェッカー",
      intro:
        "チベット語の文を貼り付けると、文法・つづり・句読点の誤りを見つけ、直した文と変更点を表示します。英語の文もチェックできます。",
      highlights: [
        { title: "助詞と格の誤り", text: "主語のあとの能格助詞の抜け（ང → ངས）など、助詞の誤りを見つけます。" },
        { title: "ツェクとシェ", text: "音節の間のツェク（་）の抜けや、文末のシェ（།）をチェックします。" },
        { title: "敬語（ཞེ་ས）", text: "文が敬語で書かれているか、普通の言い方で書かれているかを示します。" },
        { title: "変更点を一つずつ確認", text: "修正ごとに種類と短い説明が付くので、納得したものだけ使えます。" },
      ],
      steps: ["チベット語（または英語）の文を入力します。", "チェックボタン（Check）を押します。", "修正点を確認し、直した文をコピーします。"],
      faqs: [
        {
          question: "無料ですか？",
          answer: "はい。このページでは、短い文をサインインなしで 1 日に何回かチェックできます。無料プランでは Web エディターと Android アプリも使えます。",
        },
        {
          question: "どのようにチェックしていますか？",
          answer: "AI が文全体を読んで直した文を作り、元の文と比べて、変更点ごとに種類と説明を示します。",
        },
        { question: "いつも正しいですか？", answer: "いいえ。チベット語は AI にとって難しい言語です。提案は参考にして、納得したものだけ使ってください。" },
        {
          question: "長い文書もチェックできますか？",
          answer: "このページでは 300 文字までです。サインインすると、Web エディターや Android アプリでもっと長い文をチェックできます。",
        },
      ],
      targets: ["チベット語 文法チェック", "チベット語 スペルチェック", "チベット語 校正", "チベット文字 チェック"],
    },
  },
};

const ZH_CN: IntlLocaleContent = {
  locale: "zh-cn",
  lang: "zh-CN",
  ogLocale: "zh_CN",
  nativeName: "简体中文",
  // "Chinese (Simplified)" in the prompt.
  apiLanguage: "zh-cn",
  fontFamily: `${SANS}, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", ${TAIL}`,
  ui: {
    home: "首页",
    breadcrumb: "面包屑导航",
    features: "功能",
    steps: "使用方法",
    examples: "示例",
    faq: "常见问题",
    tryIt: "免费试用",
    morePages: "更多页面",
    otherLanguages: "其他语言",
    beta: "测试版",
    swap: "交换翻译方向",
    toTibetan: "中文 → 藏文",
    fromTibetan: "藏文 → 中文",
    getOnPlay: "在 Google Play 下载（Android）",
    iphoneSoon: "iPhone 版即将推出。",
    openEditor: "打开网页编辑器",
    widgetNote: "按钮文字以英文或藏文显示。",
    placeholderToTibetan: "输入要翻译成藏文的中文…",
    placeholderFromTibetan: "粘贴要翻译成中文的藏文…",
    placeholderGrammar: "输入或粘贴要检查的藏文…",
    sample: "你好！今天天气很好。",
    ctaTitle: "浏览器和 Android 都能用",
    ctaBody: "使用免费套餐登录后，可以在网页编辑器和 Android 应用中处理更长的文字。",
    exampleErgative: "漏掉作格助词",
    exampleTsheg: "漏掉音节点（་）",
  },
  pages: {
    "": {
      name: "Yigly Checker",
      metaTitle: "藏文语法检查、藏语翻译与藏文键盘",
      metaDescription:
        "Yigly Checker 是帮助书写藏文的 AI 工具：检查藏文语法和拼写，中文与藏文互译（测试版），以及 Android 藏文键盘。可以免费试用。",
      h1: "为藏文写作打造的 AI 助手",
      intro:
        "Yigly Checker 是一款帮助书写藏文（བོད་ཡིག）的 AI 工具。它可以检查藏文的语法和拼写，在中文和藏文之间翻译，在 Android 手机上还可以作为藏文输入法使用。",
      highlights: [
        { title: "语法和拼写检查", text: "找出漏掉的音节点（་）、句末的垂符（།）和助词错误，并给出修改后的句子。" },
        { title: "中文 ⇄ 藏文翻译（测试版）", text: "短文本无需登录，在本网站即可翻译。" },
        { title: "藏文键盘", text: "在 Android 上输入藏文、威利转写（Wylie）和英文。" },
        { title: "网页版和 Android", text: "可以在浏览器中的网页编辑器和 Android 应用中使用，并提供免费套餐。" },
      ],
      faqs: [
        { question: "Yigly Checker 是什么？", answer: "一款帮助书写藏文和英文的 AI 工具，由 Kharag Edition 开发。" },
        {
          question: "免费吗？",
          answer: "是的。本网站的各个页面可以不登录试用几次短文本。登录后，免费套餐每天可以在网页编辑器和 Android 应用中使用一定的额度。",
        },
        { question: "界面支持中文吗？", answer: "本页面是中文的，但应用和网页编辑器的界面是英文和藏文。翻译功能支持中文和藏文互译。" },
        { question: "iPhone 可以用吗？", answer: "iPhone 版正在准备中。目前可以使用浏览器中的网页编辑器和 Android 应用。" },
      ],
      targets: ["藏文工具", "藏文写作", "藏语 AI", "Yigly Checker"],
    },
    "tibetan-keyboard": {
      name: "藏文键盘",
      metaTitle: "藏文键盘 · 藏文输入法（Android，支持威利转写）",
      metaDescription:
        "Android 藏文输入法：支持藏文标准键盘布局、威利转写（用拉丁字母输入藏文）和英文，提供输入候选和 AI 检查。iPhone 版即将推出。",
      h1: "藏文键盘（藏文输入法）",
      intro:
        "Yigly Checker 的 Android 应用内置藏文键盘。你可以用藏文标准布局输入，也可以用威利转写（拉丁字母）输入藏文，还可以随时切换到英文键盘。",
      highlights: [
        { title: "藏文标准布局", text: "按照 Windows“Tibetan (PRC)”布局排列，并有输入叠字（下加字）的按键。" },
        { title: "威利转写输入", text: "输入“bkra shis”就会变成藏文“བཀྲ་ཤིས”，输入时可以看到预览。" },
        { title: "英文键盘和输入候选", text: "可以切换到英文布局。藏文和英文都会显示输入候选。" },
        { title: "AI 按钮", text: "通过候选栏上的按钮，检查、改写或翻译正在输入的文字。点按之前不会发送任何内容。" },
      ],
      steps: [
        "从 Google Play 安装 Yigly Checker。",
        "按照应用中的说明，在手机设置中启用键盘。",
        "在输入框中切换到 Yigly 键盘，选择藏文、威利转写或英文。",
      ],
      faqs: [
        { question: "iPhone 可以用吗？", answer: "iPhone 版藏文键盘正在准备中。在此之前，可以使用浏览器中的网页编辑器。" },
        {
          question: "什么是威利转写？",
          answer: "威利转写（Wylie）是用拉丁字母书写藏文的方法。即使不熟悉藏文键盘布局，也可以用拉丁字母输入藏文。",
        },
        { question: "免费吗？", answer: "键盘输入是免费的。AI 检查和翻译按照套餐的额度使用。" },
        {
          question: "我输入的内容会被发送吗？",
          answer: "打字和输入候选在手机上处理。只有使用 AI 检查、改写或翻译时，文字才会发送到 Yigly 的服务器。密码输入框中不能使用 AI 功能。",
        },
      ],
      targets: ["藏文输入法", "藏文键盘", "藏文输入法 安卓", "威利 藏文 输入"],
    },
    "tibetan-translator": {
      name: "中文 ⇄ 藏文翻译",
      metaTitle: "中文藏文翻译 · 藏语翻译（免费，测试版）",
      metaDescription:
        "免费在线把中文翻译成藏文、把藏文翻译成中文。短文本无需登录，译文以藏文字母显示。AI 翻译，目前为测试版。",
      h1: "中文 ⇄ 藏文翻译",
      intro:
        "输入中文，得到藏文译文；粘贴藏文，得到简体中文译文。点按箭头按钮可以交换翻译方向。翻译功能目前是测试版。",
      highlights: [
        { title: "双向翻译", text: "支持中文译成藏文，也支持藏文译成中文。" },
        { title: "藏文字母输出", text: "译文使用藏文字母（བོད་ཡིག），不是威利转写，可以直接复制。" },
        { title: "测试版", text: "这是 AI 翻译。重要文件、人名或经文，请让懂藏文的人核对。" },
        { title: "长文本请用网页编辑器", text: "本页面最多 300 个字符。登录后可以翻译更长的文本，支持 90 多种语言。" },
      ],
      steps: ["选择翻译方向。", "输入或粘贴文字，按翻译按钮（Translate）。", "复制译文。"],
      faqs: [
        { question: "免费吗？", answer: "是的。本页面每天可以不登录翻译几次短文本。" },
        {
          question: "翻译准确吗？",
          answer: "在清楚的日常句子上效果最好。藏文的 AI 翻译仍在发展中，所以目前是测试版。重要内容请让专业人士核对。",
        },
        { question: "最多可以翻译多少字？", answer: "本页面最多 300 个字符。" },
        { question: "怎样输入藏文？", answer: "在 Android 上，可以用 Yigly 的藏文键盘以藏文布局或威利转写输入。" },
      ],
      targets: ["藏语翻译", "中文翻译藏文", "藏文翻译中文", "汉藏翻译", "藏语翻译在线"],
    },
    "tibetan-grammar-checker": {
      name: "藏文语法检查",
      metaTitle: "藏文语法检查 · 藏文拼写检查（免费）",
      metaDescription:
        "免费检查藏文语法和拼写：找出漏掉的音节点（་）、垂符（།）和助词错误，并显示修改后的句子。短文本无需登录。",
      h1: "藏文语法和拼写检查",
      intro: "粘贴藏文句子，Yigly Checker 会找出语法、拼写和标点错误，并显示修改后的句子和每一处修改。也可以检查英文。",
      highlights: [
        { title: "助词和格的错误", text: "例如主语后面漏掉的作格助词（ང → ངས）。" },
        { title: "音节点和垂符", text: "检查音节之间漏掉的音节点（་）和句末的垂符（།）。" },
        { title: "敬语（ཞེ་ས）", text: "判断文字使用的是敬语还是普通说法。" },
        { title: "逐条查看修改", text: "每处修改都有类型和简短说明，你可以只采用认可的修改。" },
      ],
      steps: ["输入藏文（或英文）句子。", "按检查按钮（Check）。", "查看修改，复制修改后的句子。"],
      faqs: [
        { question: "免费吗？", answer: "是的。本页面每天可以不登录检查几次短文本。免费套餐也可以使用网页编辑器和 Android 应用。" },
        { question: "是怎么检查的？", answer: "AI 读完整段文字并给出修改后的版本，再与原文比较，逐条显示修改的类型和说明。" },
        { question: "检查结果一定正确吗？", answer: "不一定。藏文对 AI 来说很难。请把建议当作参考，只采用你认可的修改。" },
        { question: "可以检查长文档吗？", answer: "本页面最多 300 个字符。登录后，可以在网页编辑器或 Android 应用中检查更长的文字。" },
      ],
      targets: ["藏文语法检查", "藏文拼写检查", "藏文校对", "藏文错别字检查"],
    },
  },
};

const ZH_TW: IntlLocaleContent = {
  locale: "zh-tw",
  lang: "zh-TW",
  ogLocale: "zh_TW",
  nativeName: "繁體中文",
  // "Chinese (Traditional)" in the prompt. Not "chinese (traditional)": the feedback API keeps
  // language fields to 20 characters, and the widget sends this value with 👍 / 👎.
  apiLanguage: "zh-tw",
  fontFamily: `${SANS}, "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", "Noto Sans CJK TC", ${TAIL}`,
  ui: {
    home: "首頁",
    breadcrumb: "導覽路徑",
    features: "功能",
    steps: "使用方式",
    examples: "範例",
    faq: "常見問題",
    tryIt: "免費試用",
    morePages: "更多頁面",
    otherLanguages: "其他語言",
    beta: "測試版",
    swap: "交換翻譯方向",
    toTibetan: "中文 → 藏文",
    fromTibetan: "藏文 → 中文",
    getOnPlay: "在 Google Play 下載（Android）",
    iphoneSoon: "iPhone 版即將推出。",
    openEditor: "開啟網頁編輯器",
    widgetNote: "按鈕文字會以英文或藏文顯示。",
    placeholderToTibetan: "輸入要翻譯成藏文的中文…",
    placeholderFromTibetan: "貼上要翻譯成中文的藏文…",
    placeholderGrammar: "輸入或貼上要檢查的藏文…",
    sample: "你好！今天天氣很好。",
    ctaTitle: "瀏覽器和 Android 都能用",
    ctaBody: "以免費方案登入後，可以在網頁編輯器和 Android 應用程式中處理更長的文字。",
    exampleErgative: "漏掉作格助詞",
    exampleTsheg: "漏掉音節點（་）",
  },
  pages: {
    "": {
      name: "Yigly Checker",
      metaTitle: "藏文語法檢查、藏語翻譯與藏文鍵盤",
      metaDescription:
        "Yigly Checker 是協助書寫藏文的 AI 工具：檢查藏文文法與拼寫、中文與藏文互譯（測試版），以及 Android 藏文鍵盤。可以免費試用。",
      h1: "為藏文寫作打造的 AI 助理",
      intro:
        "Yigly Checker 是一款協助書寫藏文（བོད་ཡིག）的 AI 工具。它可以檢查藏文的文法與拼寫，在中文和藏文之間翻譯，在 Android 手機上也能當作藏文輸入法使用。",
      highlights: [
        { title: "文法與拼寫檢查", text: "找出漏掉的音節點（་）、句末的垂符（།）和助詞錯誤，並提供修改後的句子。" },
        { title: "中文 ⇄ 藏文翻譯（測試版）", text: "短文字不需登入，在本網站就能翻譯。" },
        { title: "藏文鍵盤", text: "在 Android 上輸入藏文、威利轉寫（Wylie）和英文。" },
        { title: "網頁版和 Android", text: "可以在瀏覽器中的網頁編輯器和 Android 應用程式中使用，並提供免費方案。" },
      ],
      faqs: [
        { question: "Yigly Checker 是什麼？", answer: "一款協助書寫藏文和英文的 AI 工具，由 Kharag Edition 開發。" },
        {
          question: "免費嗎？",
          answer: "是的。本網站的各個頁面不需登入即可試用幾次短文字。登入後，免費方案每天可以在網頁編輯器和 Android 應用程式中使用一定的額度。",
        },
        { question: "介面支援中文嗎？", answer: "本頁面是中文，但應用程式和網頁編輯器的介面是英文和藏文。翻譯功能支援中文與藏文互譯。" },
        { question: "iPhone 可以用嗎？", answer: "iPhone 版正在準備中。目前可以使用瀏覽器中的網頁編輯器和 Android 應用程式。" },
      ],
      targets: ["藏文工具", "藏文寫作", "藏語 AI", "Yigly Checker"],
    },
    "tibetan-keyboard": {
      name: "藏文鍵盤",
      metaTitle: "藏文鍵盤・藏文輸入法（Android，支援威利轉寫）",
      metaDescription:
        "Android 藏文輸入法：支援藏文標準鍵盤配置、威利轉寫（用拉丁字母輸入藏文）和英文，提供輸入建議和 AI 檢查。iPhone 版即將推出。",
      h1: "藏文鍵盤（藏文輸入法）",
      intro:
        "Yigly Checker 的 Android 應用程式內建藏文鍵盤。你可以用藏文標準配置輸入，也可以用威利轉寫（拉丁字母）輸入藏文，還能隨時切換到英文鍵盤。",
      highlights: [
        { title: "藏文標準配置", text: "依照 Windows「Tibetan (PRC)」配置排列，並有輸入疊字（下加字）的按鍵。" },
        { title: "威利轉寫輸入", text: "輸入「bkra shis」就會變成藏文「བཀྲ་ཤིས」，輸入時可以看到預覽。" },
        { title: "英文鍵盤和輸入建議", text: "可以切換到英文配置。藏文和英文都會顯示輸入建議。" },
        { title: "AI 按鈕", text: "透過建議列上的按鈕，檢查、改寫或翻譯正在輸入的文字。點按之前不會傳送任何內容。" },
      ],
      steps: [
        "從 Google Play 安裝 Yigly Checker。",
        "依照應用程式中的說明，在手機設定中啟用鍵盤。",
        "在輸入框中切換到 Yigly 鍵盤，選擇藏文、威利轉寫或英文。",
      ],
      faqs: [
        { question: "iPhone 可以用嗎？", answer: "iPhone 版藏文鍵盤正在準備中。在此之前，可以使用瀏覽器中的網頁編輯器。" },
        {
          question: "什麼是威利轉寫？",
          answer: "威利轉寫（Wylie）是用拉丁字母書寫藏文的方法。即使不熟悉藏文鍵盤配置，也可以用拉丁字母輸入藏文。",
        },
        { question: "免費嗎？", answer: "鍵盤輸入是免費的。AI 檢查和翻譯依照方案的額度使用。" },
        {
          question: "我輸入的內容會被傳送嗎？",
          answer: "打字和輸入建議都在手機上處理。只有使用 AI 檢查、改寫或翻譯時，文字才會傳送到 Yigly 的伺服器。密碼輸入框中不能使用 AI 功能。",
        },
      ],
      targets: ["藏文輸入法", "藏文鍵盤", "藏文輸入法 Android", "威利 藏文 輸入"],
    },
    "tibetan-translator": {
      name: "中文 ⇄ 藏文翻譯",
      metaTitle: "中文藏文翻譯・藏語翻譯（免費，測試版）",
      metaDescription:
        "免費線上把中文翻譯成藏文、把藏文翻譯成繁體中文。短文字不需登入，譯文以藏文字母顯示。AI 翻譯，目前為測試版。",
      h1: "中文 ⇄ 藏文翻譯",
      intro:
        "輸入中文，得到藏文譯文；貼上藏文，得到繁體中文譯文。點按箭頭按鈕可以交換翻譯方向。翻譯功能目前是測試版。",
      highlights: [
        { title: "雙向翻譯", text: "支援中文譯成藏文，也支援藏文譯成中文。" },
        { title: "以藏文字母輸出", text: "譯文使用藏文字母（བོད་ཡིག），不是威利轉寫，可以直接複製。" },
        { title: "測試版", text: "這是 AI 翻譯。重要文件、人名或經文，請讓懂藏文的人核對。" },
        { title: "長文字請用網頁編輯器", text: "本頁面最多 300 個字元。登入後可以翻譯更長的文字，支援 90 多種語言。" },
      ],
      steps: ["選擇翻譯方向。", "輸入或貼上文字，按翻譯按鈕（Translate）。", "複製譯文。"],
      faqs: [
        { question: "免費嗎？", answer: "是的。本頁面每天可以不登入翻譯幾次短文字。" },
        {
          question: "翻譯準確嗎？",
          answer: "在清楚的日常句子上效果最好。藏文的 AI 翻譯仍在發展中，所以目前是測試版。重要內容請讓專業人士核對。",
        },
        { question: "最多可以翻譯多少字？", answer: "本頁面最多 300 個字元。" },
        { question: "要怎麼輸入藏文？", answer: "在 Android 上，可以用 Yigly 的藏文鍵盤以藏文配置或威利轉寫輸入。" },
      ],
      targets: ["藏語翻譯", "藏文翻譯", "中文翻譯藏文", "藏文翻譯中文", "藏語翻譯 線上"],
    },
    "tibetan-grammar-checker": {
      name: "藏文語法檢查",
      metaTitle: "藏文語法檢查・藏文拼寫檢查（免費）",
      metaDescription:
        "免費檢查藏文文法與拼寫：找出漏掉的音節點（་）、垂符（།）和助詞錯誤，並顯示修改後的句子。短文字不需登入。",
      h1: "藏文語法與拼寫檢查",
      intro: "貼上藏文句子，Yigly Checker 會找出文法、拼寫和標點錯誤，並顯示修改後的句子和每一處修改。也可以檢查英文。",
      highlights: [
        { title: "助詞和格的錯誤", text: "例如主詞後面漏掉的作格助詞（ང → ངས）。" },
        { title: "音節點和垂符", text: "檢查音節之間漏掉的音節點（་）和句末的垂符（།）。" },
        { title: "敬語（ཞེ་ས）", text: "判斷文字使用的是敬語還是一般說法。" },
        { title: "逐條查看修改", text: "每處修改都有類型和簡短說明，你可以只採用認同的修改。" },
      ],
      steps: ["輸入藏文（或英文）句子。", "按檢查按鈕（Check）。", "查看修改，複製修改後的句子。"],
      faqs: [
        { question: "免費嗎？", answer: "是的。本頁面每天可以不登入檢查幾次短文字。免費方案也能使用網頁編輯器和 Android 應用程式。" },
        { question: "是怎麼檢查的？", answer: "AI 讀完整段文字並提供修改後的版本，再與原文比較，逐條顯示修改的類型和說明。" },
        { question: "檢查結果一定正確嗎？", answer: "不一定。藏文對 AI 來說很難。請把建議當作參考，只採用你認同的修改。" },
        { question: "可以檢查長文件嗎？", answer: "本頁面最多 300 個字元。登入後，可以在網頁編輯器或 Android 應用程式中檢查更長的文字。" },
      ],
      targets: ["藏文語法檢查", "藏文文法檢查", "藏文拼寫檢查", "藏文校對"],
    },
  },
};

const KO: IntlLocaleContent = {
  locale: "ko",
  lang: "ko",
  ogLocale: "ko_KR",
  nativeName: "한국어",
  apiLanguage: "korean",
  fontFamily: `${SANS}, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", ${TAIL}`,
  ui: {
    home: "홈",
    breadcrumb: "이동 경로",
    features: "주요 기능",
    steps: "사용 방법",
    examples: "예시",
    faq: "자주 묻는 질문",
    tryIt: "무료로 사용해 보기",
    morePages: "다른 페이지",
    otherLanguages: "다른 언어",
    beta: "베타",
    swap: "번역 방향 바꾸기",
    toTibetan: "한국어 → 티베트어",
    fromTibetan: "티베트어 → 한국어",
    getOnPlay: "Google Play에서 받기(Android)",
    iphoneSoon: "iPhone 버전은 준비 중입니다.",
    openEditor: "웹 편집기 열기",
    widgetNote: "버튼은 영어 또는 티베트어로 표시됩니다.",
    placeholderToTibetan: "티베트어로 번역할 한국어를 입력하세요…",
    placeholderFromTibetan: "한국어로 번역할 티베트어를 붙여 넣으세요…",
    placeholderGrammar: "검사할 티베트어를 입력하거나 붙여 넣으세요…",
    sample: "안녕하세요. 오늘 날씨가 좋네요.",
    ctaTitle: "브라우저에서도, Android에서도",
    ctaBody: "무료 요금제로 로그인하면 웹 편집기와 Android 앱에서 더 긴 글을 다룰 수 있습니다.",
    exampleErgative: "빠진 능격 조사",
    exampleTsheg: "빠진 음절 구분점(་)",
  },
  pages: {
    "": {
      name: "Yigly Checker",
      metaTitle: "티베트어 문법 검사·번역·키보드",
      metaDescription:
        "Yigly Checker는 티베트어 글쓰기를 돕는 AI 도구입니다. 티베트어 문법·맞춤법 검사, 한국어와 티베트어 번역(베타), Android용 티베트어 키보드를 무료로 사용해 보세요.",
      h1: "티베트어로 글을 쓰는 사람을 위한 AI 도우미",
      intro:
        "Yigly Checker는 티베트어(བོད་ཡིག) 글쓰기를 돕는 AI 도구입니다. 티베트어 문법과 맞춤법을 검사하고, 한국어와 티베트어 사이를 번역합니다. Android에서는 티베트어 키보드로도 쓸 수 있습니다.",
      highlights: [
        { title: "문법·맞춤법 검사", text: "빠진 음절 구분점(་), 문장 끝 기호(།), 조사 오류 등을 찾아 고친 문장을 보여 줍니다." },
        { title: "한국어 ⇄ 티베트어 번역(베타)", text: "짧은 글은 로그인하지 않고 이 사이트에서 번역할 수 있습니다." },
        { title: "티베트어 키보드", text: "Android에서 티베트 문자, 와일리 표기(로마자), 영어를 입력할 수 있습니다." },
        { title: "웹과 Android", text: "브라우저의 웹 편집기와 Android 앱에서 쓸 수 있으며, 무료 요금제가 있습니다." },
      ],
      faqs: [
        { question: "Yigly Checker는 무엇인가요?", answer: "티베트어와 영어 글쓰기를 돕는 AI 도구로, Kharag Edition이 만들었습니다." },
        {
          question: "무료인가요?",
          answer: "네. 이 사이트의 각 페이지에서 짧은 글을 로그인 없이 몇 번 사용해 볼 수 있습니다. 로그인하면 무료 요금제로 매일 일정량까지 웹 편집기와 Android 앱을 쓸 수 있습니다.",
        },
        {
          question: "화면이 한국어로 나오나요?",
          answer: "이 페이지는 한국어지만, 앱과 웹 편집기 화면은 영어와 티베트어입니다. 번역은 한국어와 티베트어 사이에서도 쓸 수 있습니다.",
        },
        { question: "iPhone에서 쓸 수 있나요?", answer: "iPhone 버전은 준비 중입니다. 지금은 브라우저의 웹 편집기와 Android 앱에서 쓸 수 있습니다." },
      ],
      targets: ["티베트어 도구", "티베트어 앱", "티베트어 글쓰기", "Yigly Checker"],
    },
    "tibetan-keyboard": {
      name: "티베트어 키보드",
      metaTitle: "티베트어 키보드(Android)·와일리 입력 지원",
      metaDescription:
        "Android용 티베트어 키보드. 티베트 문자 표준 자판, 와일리 표기(로마자) 입력, 영어 입력을 지원하며 입력 추천과 AI 검사도 쓸 수 있습니다. iPhone 버전은 준비 중입니다.",
      h1: "티베트어 키보드",
      intro:
        "Yigly Checker Android 앱에는 티베트어 키보드가 들어 있습니다. 티베트 문자를 표준 자판으로 입력하거나 와일리 표기(로마자)로 입력할 수 있고, 영어 자판으로도 바로 바꿀 수 있습니다.",
      highlights: [
        { title: "티베트어 표준 자판", text: "Windows의 'Tibetan (PRC)' 자판을 따른 배열이며, 겹자(아래에 붙는 글자)를 입력하는 키도 있습니다." },
        { title: "와일리 표기로 입력", text: "로마자로 'bkra shis'를 입력하면 티베트 문자 'བཀྲ་ཤིས'로 바뀌며, 입력하는 동안 미리 보기가 나옵니다." },
        { title: "영어 자판과 입력 추천", text: "영어 자판으로 바꿀 수 있고, 티베트어와 영어 모두 입력 추천이 나옵니다." },
        { title: "AI 버튼", text: "추천 막대의 버튼으로 입력 중인 글을 검사하거나 다시 쓰거나 번역할 수 있습니다. 버튼을 누르기 전에는 아무것도 보내지 않습니다." },
      ],
      steps: [
        "Google Play에서 Yigly Checker를 설치합니다.",
        "앱 안내에 따라 휴대폰 설정에서 키보드를 켭니다.",
        "입력란에서 Yigly 키보드로 바꾸고 티베트어, 와일리, 영어 중에서 고릅니다.",
      ],
      faqs: [
        { question: "iPhone에서 쓸 수 있나요?", answer: "iPhone용 티베트어 키보드는 준비 중입니다. 그동안은 브라우저의 웹 편집기를 이용해 주세요." },
        {
          question: "와일리 표기란 무엇인가요?",
          answer: "티베트 문자를 로마자로 적는 방법입니다. 티베트어 자판 배열을 몰라도 로마자로 티베트 문자를 입력할 수 있습니다.",
        },
        { question: "무료인가요?", answer: "키보드 입력은 무료입니다. AI 검사와 번역은 요금제의 사용량 안에서 쓸 수 있습니다." },
        {
          question: "입력한 내용이 전송되나요?",
          answer: "글자 입력과 입력 추천은 휴대폰 안에서 처리됩니다. AI 검사, 다시 쓰기, 번역을 사용할 때만 글이 Yigly 서버로 전송됩니다. 비밀번호 입력란에서는 AI 기능을 쓸 수 없습니다.",
        },
      ],
      targets: ["티베트어 키보드", "티베트어 입력", "티베트 문자 입력 Android", "와일리 입력"],
    },
    "tibetan-translator": {
      name: "한국어 ⇄ 티베트어 번역기",
      metaTitle: "한국어 티베트어 번역기(무료, 베타)",
      metaDescription:
        "한국어를 티베트어로, 티베트어를 한국어로 무료 번역합니다. 짧은 글은 로그인 없이 쓸 수 있고, 결과는 티베트 문자로 나옵니다. AI 번역 베타입니다.",
      h1: "한국어 ⇄ 티베트어 번역기",
      intro:
        "한국어를 입력하면 티베트 문자로, 티베트어를 붙여 넣으면 한국어로 번역합니다. 화살표 버튼으로 번역 방향을 바꿀 수 있습니다. 이 번역 기능은 베타입니다.",
      highlights: [
        { title: "양방향 번역", text: "한국어에서 티베트어로, 티베트어에서 한국어로 모두 번역합니다." },
        { title: "티베트 문자로 출력", text: "번역 결과는 와일리 표기가 아닌 티베트 문자(བོད་ཡིག)로 나오므로 바로 복사할 수 있습니다." },
        { title: "베타", text: "AI 번역입니다. 중요한 문서, 이름, 경전 등은 티베트어를 잘 아는 사람에게 확인받으세요." },
        { title: "긴 글은 웹 편집기에서", text: "이 페이지에서는 300자까지입니다. 로그인하면 더 긴 글을 90개가 넘는 언어와 번역할 수 있습니다." },
      ],
      steps: ["번역 방향을 고릅니다.", "글을 입력하거나 붙여 넣고 번역 버튼(Translate)을 누릅니다.", "번역 결과를 복사합니다."],
      faqs: [
        { question: "무료인가요?", answer: "네. 이 페이지에서는 짧은 글을 로그인 없이 하루에 몇 번 번역할 수 있습니다." },
        {
          question: "번역은 얼마나 정확한가요?",
          answer: "알기 쉬운 일상 문장에서 가장 잘 작동합니다. 티베트어 AI 번역은 아직 발전하는 중이라 베타로 제공합니다. 중요한 내용은 전문가에게 확인받으세요.",
        },
        { question: "몇 글자까지 번역할 수 있나요?", answer: "이 페이지에서는 300자까지입니다." },
        { question: "티베트 문자는 어떻게 입력하나요?", answer: "Android에서는 Yigly 티베트어 키보드로 티베트어 자판이나 와일리 표기로 입력할 수 있습니다." },
      ],
      targets: ["티베트어 번역", "티베트어 번역기", "한국어 티베트어 번역", "티베트어 한국어 번역"],
    },
    "tibetan-grammar-checker": {
      name: "티베트어 문법 검사",
      metaTitle: "티베트어 문법 검사·맞춤법 검사(무료)",
      metaDescription:
        "티베트어 문법과 맞춤법을 무료로 검사합니다. 빠진 음절 구분점(་), 문장 끝 기호(།), 조사 오류를 찾아 고친 문장을 보여 줍니다. 짧은 글은 로그인 없이 가능합니다.",
      h1: "티베트어 문법·맞춤법 검사기",
      intro:
        "티베트어 문장을 붙여 넣으면 문법, 맞춤법, 문장 부호 오류를 찾아 고친 문장과 바뀐 부분을 보여 줍니다. 영어 문장도 검사할 수 있습니다.",
      highlights: [
        { title: "조사와 격 오류", text: "주어 뒤에 빠진 능격 조사(ང → ངས) 같은 오류를 찾습니다." },
        { title: "음절 구분점과 문장 끝 기호", text: "음절 사이에 빠진 구분점(་, 체그)과 문장 끝의 기호(།, 셰)를 검사합니다." },
        { title: "높임말(ཞེ་ས)", text: "글이 높임말로 쓰였는지 보통 말로 쓰였는지 알려 줍니다." },
        { title: "고친 부분을 하나씩 확인", text: "고친 곳마다 종류와 짧은 설명이 붙어 있어, 동의하는 것만 받아들일 수 있습니다." },
      ],
      steps: ["티베트어(또는 영어) 문장을 입력합니다.", "검사 버튼(Check)을 누릅니다.", "고친 부분을 확인하고 고친 문장을 복사합니다."],
      faqs: [
        {
          question: "무료인가요?",
          answer: "네. 이 페이지에서는 짧은 글을 로그인 없이 하루에 몇 번 검사할 수 있습니다. 무료 요금제로 웹 편집기와 Android 앱도 쓸 수 있습니다.",
        },
        { question: "어떻게 검사하나요?", answer: "AI가 글 전체를 읽고 고친 문장을 만든 뒤, 원문과 비교해 고친 곳마다 종류와 설명을 보여 줍니다." },
        { question: "항상 정확한가요?", answer: "아니요. 티베트어는 AI에게 어려운 언어입니다. 제안은 참고로만 보고 동의하는 것만 쓰세요." },
        {
          question: "긴 문서도 검사할 수 있나요?",
          answer: "이 페이지에서는 300자까지입니다. 로그인하면 웹 편집기나 Android 앱에서 더 긴 글을 검사할 수 있습니다.",
        },
      ],
      targets: ["티베트어 문법 검사", "티베트어 맞춤법 검사", "티베트어 교정", "티베트 문자 검사"],
    },
  },
};

export const INTL_CONTENT: Record<IntlLocale, IntlLocaleContent> = { ja: JA, "zh-cn": ZH_CN, "zh-tw": ZH_TW, ko: KO };

export function isIntlLocale(value: string): value is IntlLocale {
  return (INTL_LOCALES as readonly string[]).includes(value);
}

export function isIntlSubPage(value: string): value is Exclude<IntlPageKind, ""> {
  return (INTL_SUB_PAGES as readonly string[]).includes(value);
}

/** Site path of a page: "/ja", "/ja/tibetan-keyboard". */
export function intlPath(locale: IntlLocale, kind: IntlPageKind): string {
  return kind ? `/${locale}/${kind}` : `/${locale}`;
}

/** The English page a locale's page matches, or null when there is none yet. */
export function englishEquivalent(locale: IntlLocale, kind: IntlPageKind): string | null {
  if (kind !== "tibetan-translator") return ENGLISH_EQUIVALENT[kind];
  // English has a translator page per language; both Chinese pages match the one Chinese page.
  const language = { ja: "japanese", "zh-cn": "chinese", "zh-tw": "chinese", ko: "korean" }[locale];
  return `/translate/${language}-to-tibetan`;
}

/**
 * hreflang set of a page (site paths; Next resolves them against metadataBase): the same page in
 * every locale here, its English equivalent ("en") and "x-default" → English. Without an English
 * page, there is no "en" and no "x-default".
 */
export function intlLanguages(locale: IntlLocale, kind: IntlPageKind): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of INTL_LOCALES) languages[INTL_CONTENT[l].lang] = intlPath(l, kind);
  const english = englishEquivalent(locale, kind);
  if (english) {
    languages.en = english;
    languages["x-default"] = english;
  }
  return languages;
}

/**
 * For an English page: its hreflang set, or undefined when no page here matches it. Use it in the
 * English page's metadata: `alternates: { canonical: path, languages: intlLanguagesForEnglishPath(path) }`.
 * A translator page for Chinese lists both Chinese pages; the other locales have their own pair page.
 */
export function intlLanguagesForEnglishPath(englishPath: string): Record<string, string> | undefined {
  let found: Record<string, string> | undefined;
  for (const locale of INTL_LOCALES) {
    for (const kind of INTL_PAGE_KINDS) {
      if (englishEquivalent(locale, kind) !== englishPath) continue;
      found ??= { en: englishPath, "x-default": englishPath };
      found[INTL_CONTENT[locale].lang] = intlPath(locale, kind);
    }
  }
  return found;
}

/** Sitemap entries for the 16 pages, each with its hreflang set (absolute URLs). */
export function intlSitemapEntries(lastModified: Date): MetadataRoute.Sitemap {
  return INTL_LOCALES.flatMap((locale) =>
    INTL_PAGE_KINDS.map((kind) => ({
      url: absoluteUrl(intlPath(locale, kind)),
      lastModified,
      changeFrequency: "monthly" as const,
      priority: kind ? 0.7 : 0.8,
      alternates: {
        languages: Object.fromEntries(Object.entries(intlLanguages(locale, kind)).map(([k, p]) => [k, absoluteUrl(p)])),
      },
    })),
  );
}
