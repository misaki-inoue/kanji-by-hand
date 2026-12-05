// Hard-coded mockup data. Only 10級 is playable; higher levels are shown locked.

const KYU10_FIRST = ['一', '二', '三', '山', '川', '日', '月', '人', '口', '木', '火', '水'];
const KYU10_REST =
  '右雨円王音下花貝学気九休玉金空犬見五校左子四糸字耳七車手十出女小上森正生青夕石赤千先早草足村大男竹中虫町天田土入年白八百文本名目立力林六';

export const LEVELS = [
  { id: '10', jp: '10級', en: 'Level 10', kanji: [...KYU10_FIRST, ...KYU10_REST] },
  { id: '9', jp: '9級', en: 'Level 9', kanji: [], locked: true },
  { id: '8', jp: '8級', en: 'Level 8', kanji: [], locked: true },
  { id: '7', jp: '7級', en: 'Level 7', kanji: [], locked: true },
  { id: '6', jp: '6級', en: 'Level 6', kanji: [], locked: true },
  { id: '5', jp: '5級', en: 'Level 5', kanji: [], locked: true },
];

// Readings & meanings (only for the first kanji in the mockup).
export const INFO = {
  一: { on: 'イチ', kun: 'ひと(つ)', romaji: 'ichi / hito(tsu)', en: 'one' },
  二: { on: 'ニ', kun: 'ふた(つ)', romaji: 'ni / futa(tsu)', en: 'two' },
  三: { on: 'サン', kun: 'みっ(つ)', romaji: 'san / mit(tsu)', en: 'three' },
  山: { on: 'サン', kun: 'やま', romaji: 'san / yama', en: 'mountain' },
  川: { on: 'セン', kun: 'かわ', romaji: 'sen / kawa', en: 'river' },
  日: { on: 'ニチ', kun: 'ひ', romaji: 'nichi / hi', en: 'sun, day' },
  月: { on: 'ゲツ', kun: 'つき', romaji: 'getsu / tsuki', en: 'moon, month' },
  人: { on: 'ジン', kun: 'ひと', romaji: 'jin / hito', en: 'person' },
  口: { on: 'コウ', kun: 'くち', romaji: 'kō / kuchi', en: 'mouth' },
  木: { on: 'モク', kun: 'き', romaji: 'moku / ki', en: 'tree' },
  火: { on: 'カ', kun: 'ひ', romaji: 'ka / hi', en: 'fire' },
  水: { on: 'スイ', kun: 'みず', romaji: 'sui / mizu', en: 'water' },
};

// Sentence segments: plain strings, or [kanji, furigana].
export const SENTENCES = [
  { seg: [['一', 'ひと'], 'つ ください。'], romaji: 'Hitotsu kudasai.', en: 'One, please.' },
  { seg: ['りんごが ', ['二', 'ふた'], 'つ あります。'], romaji: 'Ringo ga futatsu arimasu.', en: 'There are two apples.' },
  { seg: [['三', 'さん'], 'じに あいましょう。'], romaji: 'Sanji ni aimashō.', en: "Let's meet at three o'clock." },
  { seg: [['山', 'やま'], 'に のぼります。'], romaji: 'Yama ni noborimasu.', en: 'I climb the mountain.' },
  { seg: [['川', 'かわ'], 'で さかなを つります。'], romaji: 'Kawa de sakana o tsurimasu.', en: 'I fish in the river.' },
  { seg: [['日', 'にち'], 'よう', ['日', 'び'], 'に あそびます。'], romaji: 'Nichiyōbi ni asobimasu.', en: 'I play on Sunday.' },
  { seg: [['月', 'つき'], 'が きれいです。'], romaji: 'Tsuki ga kirei desu.', en: 'The moon is beautiful.' },
  { seg: ['あの ', ['人', 'ひと'], 'は やさしいです。'], romaji: 'Ano hito wa yasashii desu.', en: 'That person is kind.' },
  { seg: [['口', 'くち'], 'を ', ['大', 'おお'], 'きく あけて ください。'], romaji: 'Kuchi o ōkiku akete kudasai.', en: 'Please open your mouth wide.' },
  { seg: [['木', 'き'], 'の ', ['下', 'した'], 'で やすみます。'], romaji: 'Ki no shita de yasumimasu.', en: 'I rest under the tree.' },
  { seg: [['火', 'ひ'], 'を つけます。'], romaji: 'Hi o tsukemasu.', en: 'I light a fire.' },
  { seg: [['水', 'みず'], 'を のみます。'], romaji: 'Mizu o nomimasu.', en: 'I drink water.' },
  { seg: [['山', 'やま'], 'の ', ['上', 'うえ'], 'に ', ['月', 'つき'], 'が でました。'], romaji: 'Yama no ue ni tsuki ga demashita.', en: 'The moon came out above the mountain.' },
  { seg: [['川', 'かわ'], 'の ', ['水', 'みず'], 'は つめたいです。'], romaji: 'Kawa no mizu wa tsumetai desu.', en: 'The river water is cold.' },
  { seg: [['三', 'さん'], ['人', 'にん'], 'で ', ['山', 'やま'], 'へ いきます。'], romaji: 'Sannin de yama e ikimasu.', en: 'Three of us go to the mountain.' },
];

export const T = {
  jp: {
    title: '手書き漢字',
    today: '今日の漢字',
    quota: '1日のノルマ',
    level: '漢検レベル',
    locked: '準備中',
    tapToStart: '漢字をタップして練習しよう',
    strokes: (n) => `${n}画`,
    order: '書き順',
    trace: (i, n) => `${i} / ${n}画目をなぞろう`,
    traceDone: 'よくできました！',
    retry: 'やり直す',
    back: '← もどる',
    next: '次へ',
    on: '音',
    kun: '訓',
    memoTitle: '暗記タイム',
    memoHint: '今日の漢字を使った文を覚えよう',
    gotIt: '覚えた！',
    allDone: '今日のノルマ達成！🎉',
    allDoneSub: 'また明日も続けよう',
    goMemo: '暗記タイムへ',
    streak: (n) => `${n}日連続`,
    noSentence: 'この漢字の例文は準備中です',
    reset: '今日をリセット',
  },
  en: {
    title: 'Kanji by Hand',
    today: "Today's kanji",
    quota: 'Daily goal',
    level: 'Kanken level',
    locked: 'Soon',
    tapToStart: 'Tap a kanji to practice',
    strokes: (n) => `${n} strokes`,
    order: 'Stroke order',
    trace: (i, n) => `Trace stroke ${i} of ${n}`,
    traceDone: 'Nice work!',
    retry: 'Retry',
    back: '← Back',
    next: 'Next',
    on: 'On',
    kun: 'Kun',
    memoTitle: 'Memorize',
    memoHint: "Learn these sentences with today's kanji",
    gotIt: 'Got it!',
    allDone: 'Daily goal complete! 🎉',
    allDoneSub: 'Come back tomorrow to keep your streak',
    goMemo: 'Start memorizing',
    streak: (n) => `${n}-day streak`,
    noSentence: 'Sample sentences for this kanji are coming soon',
    reset: 'Reset today',
  },
};
