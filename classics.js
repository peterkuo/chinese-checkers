'use strict';

// Classic Games, Tactical Jump Chains, Fast-Pace Studies & Endgame Puzzles for Chinese Checkers 1v1.
// Every position and move sequence is 100% engine-verified.
const CCClassics = (() => {
  const CATEGORIES = [
    { id: 'all',      labelKey: 'studyCatAll' },
    { id: 'opening',  labelKey: 'studyCatOpening' },
    { id: 'tactics',  labelKey: 'studyCatTactics' },
    { id: 'fastpace', labelKey: 'studyCatFastPace' },
    { id: 'endgame',  labelKey: 'studyCatEndgame' }
  ];

  const GAMES = [
    {
      id: 'std-center-express',
      cat: 'opening',
      title: {
        'zh-TW': '中軸飛梯開局（標準連跳）',
        'zh-CN': '中轴飞梯开局（标准连跳）',
        en: 'Central Axis Express (Standard)'
      },
      note: {
        'zh-TW': '雙邊從第 3 手起即搭起中路四連跳階梯，示範如何讓後排子（a1、b2）直接飛越半場。',
        'zh-CN': '双边从第 3 手起即搭起中路四连跳阶梯，示范如何让后排子（a1、b2）直接飞越半场。',
        en: 'Both sides build a central stepping-stone ladder by move 3, launching rear marbles (a1, b2) straight across the midline.'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: null,
      moves: ['a3-g5','a15-g13','g5-f6','g13-f12','a1-a3-g5-e7','a17-a15-g13-e11','d4-h5','b15-f13-f11','b2-d4-g6-e6-e8','d14-h13','b3-f5-f7-d7','b16-d14-g12-e10','b4-d4-g6','f11-d9-f7','f6-d8','h13-b15-f13-f11-d9']
    },
    {
      id: 'std-wing-push',
      cat: 'opening',
      title: {
        'zh-TW': '前鋒先探路開局',
        'zh-CN': '前锋先探路开局',
        en: 'Vanguard Step Opening'
      },
      note: {
        'zh-TW': '先移前排 b4-f5 保留連跳彈性，緊接著用 c3、a1、b2 依序接力推進。',
        'zh-CN': '先移前排 b4-f5 保留连跳弹性，紧接着用 c3、a1、b2 依序接力推进。',
        en: 'Pushing the front marble b4-f5 first keeps flexible relay angles for c3, a1, and b2.'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: null,
      moves: ['b4-f5','a15-g13','c3-g5-e5','g13-f12','a1-c3-g5','a17-a15-g13-e11','b2-b4-g6','d14-h13','a4-f6-h6','b16-d14-g12-e12-e10','b3-h5-f7','b15-f13-f11-d9','a2-a4-f6-f8','e11-e9-g7','g6-e8-d10-f10','g7-i5-c3']
    },
    {
      id: 'std-midgame-bridge',
      cat: 'tactics',
      title: {
        'zh-TW': '中盤搭橋與落後子救援',
        'zh-CN': '中盘搭桥与落后子救援',
        en: 'Midgame Bridge & Straggler Rescue'
      },
      note: {
        'zh-TW': '紅方 a2、a4 尚在後方，示範如何邊拉起後衛、邊藉對手棋子反搭三連跳攻入敵陣。',
        'zh-CN': '红方 a2、a4 尚在后方，示范如何边拉起后卫、边借对手棋子反搭三连跳攻入敌阵。',
        en: 'Red rescues trailing marbles a2 and a4 while using opponent stones to launch multi-hop raids into the enemy triangle.'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: 'CC1:w:sa:d8,e8,f8,d7,e7,g7,g6,h5,a4,a2:c15,a14,b14,c14,f12,e11,f11,e10,d9,f7',
      moves: ['a2-a3','e11-e9','a3-e5','c15-g13-e11-g11','e8-f10-h12','f12-f10-e8','a4-d6','c14-g13','h12-f10-f12-c14','b14-g12-g10','e5-c7','g13-f13','h5-h6','a14-f12-f10','d6-b8','f13-f12']
    },
    {
      id: 'std-center-clash',
      cat: 'tactics',
      title: {
        'zh-TW': '中腹對衝與借橋反跳',
        'zh-CN': '中腹对冲与借桥反跳',
        en: 'Center Clash & Counter-Jump'
      },
      note: {
        'zh-TW': '雙方在中盤形成密集交錯陣型，每一步都要提防幫對手架出長距離回跳橋。',
        'zh-CN': '双方在中盘形成密集交错阵型，每一步都要提防帮对手架出长距离回跳桥。',
        en: 'In dense midgame contact, every advance must balance your own hop chains against giving the opponent a highway.'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: 'CC1:w:sa:c14,b8,d8,f8,c7,d7,e7,g7,g6,h6:f12,f11,g11,e10,f10,g10,d9,e9,e8,f7',
      moves: ['h6-h7','f11-f9','d7-b7-b9','g11-g9','g6-g8-h10','f10-g8-g6','b8-c10','g10-h8-h6-f6','b9-d11','f12-e11','d11-d12','e10-d10','f8-e10-e12','e11-c9','h10-h11','e8-e6']
    },
    {
      id: 'fp-opening-rocket',
      cat: 'fastpace',
      title: {
        'zh-TW': '遠距大跳開局（Fast-Pace）',
        'zh-CN': '远距大跳开局（Fast-Pace）',
        en: 'Fast-Pace Super-Hop Opening'
      },
      note: {
        'zh-TW': '遠距對稱大跳模式：棋子可沿直線隔任意相等空洞跨子連跳，開局第 16 手即出現橫跨半盤的長跳。',
        'zh-CN': '远距对称大跳模式：棋子可沿直线隔任意相等空洞跨子连跳，开局第 16 手即出现横跨半盘的长跳。',
        en: 'In Fast-Pace mode, symmetric long hops let marbles soar across open lanes in a single turn.'
      },
      rules: { jump: 'fast', win: 'antiBlockade' },
      setup: null,
      moves: ['a3-g5','a15-g13','a1-a3-e5-i5','a17-a15-e13-i13','a2-d6','b14-f13','b3-h5','c15-a15-g11','c4-f6','b15-d11','b2-e6-g6','a16-h12-f10','i5-h6','a14-f12-g8','g5-g7-g9','f13-h13-b15-b7']
    },
    {
      id: 'fp-mega-chain',
      cat: 'fastpace',
      title: {
        'zh-TW': '大跳五段跨盤神跳',
        'zh-CN': '大跳五段跨盘神跳',
        en: 'Fast-Pace 5-Segment Mega Chain'
      },
      note: {
        'zh-TW': '觀摩 d6-a2-i10-c10-e12 與 h13-f13-f9-h9-b3 等連續遠距對稱大跳，體會節奏暴衝的快感。',
        'zh-CN': '观摩 d6-a2-i10-c10-e12 与 h13-f13-f9-h9-b3 等连续远距对称大跳，体会节奏暴冲的快感。',
        en: 'Watch sweeping multi-segment symmetric chains like d6-a2-i10-c10-e12 cross nearly the entire star.'
      },
      rules: { jump: 'fast', win: 'antiBlockade' },
      setup: 'CC1:w:fa:g9,d6,f6,g6,h6,h5,a4,b4,d4,c3:b16,c14,d14,g13,i13,d11,g11,f10,g8,b7',
      moves: ['h5-h7-f9-f11','c14-h13','d6-a2-i10-c10-e12','d14-g12','e12-i12-d14','f10-i6','c3-i5-i7','h13-f13-f9-h9-b3','h6-j6-h8-g10','i13-e9-i9','f6-h6-j6-h8-f8-i12','b16-c15','d14-b16','i9-j8','i12-j13','c15-e11']
    },
    {
      id: 'fp-endgame-sprint',
      cat: 'fastpace',
      title: {
        'zh-TW': '大跳收官直衝尖端',
        'zh-CN': '大跳收官直冲尖端',
        en: 'Fast-Pace Tip Sprint Endgame'
      },
      note: {
        'zh-TW': '首步 i7-m13-g13-e13-a15-a17 一口氣六點連跳直達敵陣尖端！',
        'zh-CN': '首步 i7-m13-g13-e13-a15-a17 一口气六点连跳直达敌阵尖端！',
        en: 'The opening move i7-m13-g13-e13-a15-a17 chains 5 symmetric hops straight into the opponent tip!'
      },
      rules: { jump: 'fast', win: 'antiBlockade' },
      setup: 'CC1:w:fa:a16,b16,a14,f13,j13,g12,j10,i7,h6,f5:c9,g8,j8,b7,c7,c6,j5,a4,b4,b3',
      moves: ['i7-m13-g13-e13-a15-a17','c7-a1','h6-g7','g8-g6','f5-g5','c9-c8','g5-m5-i11','b7-b6','j10-k11','b6-d6-a2','k11-g11-g13-e13-a15-g9-k13-i13','b4-b2','i11-c15','j8-j7','g7-g8','c8-d7']
    },
    {
      id: 'end-one-move-win',
      cat: 'endgame',
      title: {
        'zh-TW': '殘局題：一步跳進致勝',
        'zh-CN': '残局题：一步跳进制胜',
        en: 'Puzzle: One-Move Winning Hop'
      },
      note: {
        'zh-TW': '紅方先走！找出唯一能讓第 10 顆棋子一步跨入敵陣最後空位（d14）的連跳路徑。',
        'zh-CN': '红方先走！找出唯一能让第 10 颗棋子一步跨入敌阵最后空位（d14）的连跳路径。',
        en: 'Red to move! Find the immediate hop that lands the 10th marble into the last open goal hole (d14).'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: 'CC1:w:sa:a17,a16,b16,a15,b15,c15,a14,b14,c14,g12:a1,a2,b2,a3,b3,c3,a4,b4,c4,h13',
      moves: ['g12-d14']
    },
    {
      id: 'end-anti-blockade',
      cat: 'endgame',
      title: {
        'zh-TW': '殘局題：防堵死護盾判定',
        'zh-CN': '残局题：防堵死护盾判定',
        en: 'Puzzle: Anti-Blockade Win'
      },
      note: {
        'zh-TW': '綠方刻意留 1 子賴在 a17 尖端不走！在「防堵死」規則下，紅方只需補滿最後一個空位 c14 立即獲勝。',
        'zh-CN': '绿方刻意留 1 子赖在 a17 尖端不走！在「防堵死」规则下，红方只需补满最后一个空位 c14 立即获胜。',
        en: 'Green tries to camp 1 marble at a17! Under Anti-Blockade rules, Red fills the last open slot (c14) to win immediately.'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: 'CC1:w:sa:a16,b16,a15,b15,c15,a14,b14,d14,g13,f12:a17,a1,a2,b2,a3,b3,c3,a4,b4,c4',
      moves: ['f12-c14']
    },
    {
      id: 'end-master-finish',
      cat: 'endgame',
      title: {
        'zh-TW': '大師標準殘局收官戰',
        'zh-CN': '大师标准残局收官战',
        en: 'Master Standard Endgame Race'
      },
      note: {
        'zh-TW': '雙方都在最後 8 手衝刺入陣，注意陣內整理順序與最後幾手連跳卡位。',
        'zh-CN': '双方都在最后 8 手冲刺入阵，注意阵内整理顺序与最后几手连跳卡位。',
        en: 'Both sides race to pack their final marbles home—every tempo and interior tidy-up counts.'
      },
      rules: { jump: 'standard', win: 'antiBlockade' },
      setup: 'CC1:w:sa:a17,a16,a15,b15,a14,d13,d12,h12,h11,d9:e7,h7,h6,f5,h5,b3,c3,a2,b2,a1',
      moves: ['h11-h13','h7-g7','d9-e10','g7-i5-g5','e10-f11','h6-c4-f6-a4','f11-f12','e7-f6','a16-b16','f6-c4','a14-a16','g5-e5-a3','f12-f13','f5-b4','d12-e13','h5-d4']
    }
  ];

  function localized(obj, lang) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    return obj[lang] || obj['en'] || obj['zh-TW'] || Object.values(obj)[0] || '';
  }

  return { CATEGORIES, GAMES, localized };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CCClassics;
}
