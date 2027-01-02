/*
 * Family Chess — PGN Parser, Classic Kids-Teaching Games Library, Custom FEN Validator & Random Game Generator
 * Pure UMD module (zero DOM dependencies) verified automatically by tests/pgn_library.test.js
 */
(function (global) {
  'use strict';

  const ChessEngine =
    typeof module !== 'undefined' && module.exports ? require('./engine.js') : global.ChessEngine;
  const ChessAI =
    typeof module !== 'undefined' && module.exports ? require('./ai.js') : global.ChessAI;

  const CLASSIC_CATEGORIES = ['all', 'traps', 'attack', 'brilliancy', 'openings'];

  // 12 verified kid-friendly classic teaching games (4 categories × 3 games × 6 languages)
  const CLASSIC_GAMES = [
    // =========================================================
    // 1. Opening Traps & Defense (开局陷阱与防御)
    // =========================================================
    {
      id: 'c01_scholars_mate',
      category: 'traps',
      difficulty: 1,
      year: 'Classic',
      white: 'White',
      black: 'Black',
      result: '1-0',
      title: {
        zh: '四步绝杀（学者将死）',
        ja: 'スカラーズ・メイト（4手詰み）',
        en: "Scholar's Mate (4-Move Checkmate)",
        fr: 'Le Mat du Berger (4 coups)',
        de: 'Schäfermatt (Matt in 4 Zügen)',
        es: 'Mate Pastor (en 4 jugadas)',
      },
      lesson: {
        zh: '认识开局最脆弱的 f7 格！学会后象配合，也学会下棋前保护 f7 不中招。',
        ja: '序盤で最も弱い f7 マスを学ぼう！クイーン＆ビショップ攻撃と守り方の基本。',
        en: 'Learn why f7 is the weakest starting square — and how Queen + Bishop team up!',
        fr: 'Découvrez la faiblesse de la case f7 et la batterie Dame + Fou.',
        de: 'Lerne die schwache f7-Stelle kennen — und wie Dame + Läufer zusammenspielen!',
        es: 'Aprende por qué f7 es el punto más débil y cómo cooperan Dama y Alfil.',
      },
      pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
    },
    {
      id: 'c02_defend_scholars',
      category: 'traps',
      difficulty: 1,
      year: 'Lesson',
      white: 'Early Queen',
      black: 'Smart Defender',
      result: '*',
      title: {
        zh: '破解四步绝杀（惩罚早出皇后）',
        ja: 'スカラーズ・メイト撃退法',
        en: "Crushing Scholar's Mate",
        fr: 'Contrer le Mat du Berger',
        de: 'Schäfermatt sicher abwehren',
        es: 'Cómo derrotar el Mate Pastor',
      },
      lesson: {
        zh: '对手太早冲出皇后别害怕！先用马保 e5，再挺 g6 赶跑白后，边防御边反击！',
        ja: '早いクイーン攻撃も怖くない！Nc6 → g6 → Nf6 で反撃しながら展開しよう。',
        en: 'Never fear an early Queen! Defend e5 with Nc6, kick the Queen with g6, and counterattack!',
        fr: 'Ne craignez pas la sortie précoce de la Dame : défendez e5, chassez-la avec g6 et contre-attaquez !',
        de: 'Keine Angst vor der frühen Dame! Decke e5, vertreibe sie mit g6 und greife an!',
        es: '¡No temas a la Dama temprana! Defiende e5, expúlsala con g6 y contraataca.',
      },
      pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6 5. Qb3 Nd4 6. Bxf7+ Ke7 7. Qc4 b5',
    },
    {
      id: 'c03_fools_mate',
      category: 'traps',
      difficulty: 1,
      year: 'Classic',
      white: 'Careless King',
      black: 'Alert Queen',
      result: '0-1',
      title: {
        zh: '愚人将死（国际象棋最快 2 步绝杀）',
        ja: 'フールズ・メイト（最短2手詰み）',
        en: "Fool's Mate (Fastest 2-Move Mate)",
        fr: 'Le Mat du Lion (Mat en 2 coups)',
        de: 'Narrenmatt (Schnellstes Matt in 2)',
        es: 'Mate del Loco (en 2 jugadas)',
      },
      lesson: {
        zh: '千万别在开局乱推国王身前的 f 兵和 g 兵，否则斜线大门洞开直接被绝杀！',
        ja: '序盤に f と g ポーンを不用意に突くと、キングへの斜め道が開いて2手で詰むよ！',
        en: 'Never weaken the f- and g-pawns in front of your King — an open diagonal means instant mate!',
        fr: "N'affaiblissez jamais les pions f et g devant votre Roi : la diagonale ouverte est fatale !",
        de: 'Schwäche niemals f- und g-Bauer vor deinem König — sonst droht sofortiges Matt!',
        es: 'Nunca debilites los peones f y g frente a tu Rey: ¡la diagonal abierta es fatal!',
      },
      pgn: '1. f3 e5 2. g4 Qh4# 0-1',
    },

    // =========================================================
    // 2. Classic Attacks & Sacrifices (经典闪击与弃子教学)
    // =========================================================
    {
      id: 'c04_legals_mate',
      category: 'attack',
      difficulty: 2,
      year: '1750',
      white: 'De Légal',
      black: 'Saint Brieuc',
      result: '1-0',
      title: {
        zh: '莱加尔弃后绝杀（1750）',
        ja: 'レガルのメイト（1750年・クイーン捨て）',
        en: "Légal's Mate (Queen Sacrifice, 1750)",
        fr: 'Le Mat de Légal (1750)',
        de: 'Seekadettenmatt / Légal (1750)',
        es: 'Mate de Légal (Sacrificio de Dama, 1750)',
      },
      lesson: {
        zh: '历史最著名的「故意送皇后」陷阱！对手贪吃白后，两匹马加一头象联手绝杀黑王！',
        ja: '史上最も有名なクイーン捨ての罠！欲張ってクイーンを取ると軽駒3つで華麗に詰み！',
        en: 'Chess history’s most famous Queen sacrifice trap — three minor pieces deliver a stunning mate!',
        fr: 'Le piège de sacrifice de Dame le plus célèbre : 3 pièces légères matent le Roi au centre !',
        de: 'Die berühmteste Damenopfer-Falle: Drei Leichtfiguren setzen den König herrlich Matt!',
        es: 'La trampa de sacrificio de Dama más famosa: ¡tres piezas menores rematan al Rey!',
      },
      pgn: '1. e4 e5 2. Nf3 d6 3. Bc4 Nc6 4. Nc3 Bg4 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0',
    },
    {
      id: 'c05_fried_liver',
      category: 'attack',
      difficulty: 2,
      year: 'Classic',
      white: 'Italian Attacker',
      black: 'King in Center',
      result: '1-0',
      title: {
        zh: '煎肝攻击（骑士冲锋杀招）',
        ja: 'フライド・リバー・アタック',
        en: 'Fried Liver Attack (f7 Knight Sac)',
        fr: 'Attaque Fegatello (Sacrifice en f7)',
        de: 'Fried-Liver-Angriff (f7-Opfer)',
        es: 'Ataque Fegatello (Sacrificio en f7)',
      },
      lesson: {
        zh: '在意大利开局中，白马大胆牺牲在 f7 格，把黑王拉到棋盘中央展开精彩猎王攻击！',
        ja: 'イタリアン・ゲームの超攻撃戦法！f7 にナイトを捨てて黒キングを中央へ引きずり出す！',
        en: 'A fearless Knight sacrifice on f7 drags the Black King into the middle for a thrilling king hunt!',
        fr: 'Un sacrifice de Cavalier audacieux en f7 attire le Roi noir au centre pour une chasse spectaculaire !',
        de: 'Ein mutiges Springeropfer auf f7 lockt den schwarzen König zur Königsjagd ins Zentrum!',
        es: 'Un valiente sacrificio de Caballo en f7 saca al Rey negro al centro para una gran caza.',
      },
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Nb4 9. Qe4 c6 10. a3 Na6 11. d4',
    },
    {
      id: 'c06_italian_development',
      category: 'attack',
      difficulty: 1,
      year: 'Lesson',
      white: 'White',
      black: 'Black',
      result: '*',
      title: {
        zh: '意大利开局：黄金出子三原则',
        ja: 'イタリアン・ゲーム：序盤の黄金ルール',
        en: 'Italian Game: Golden Opening Rules',
        fr: 'Partie Italienne : Principes d’ouverture',
        de: 'Italienische Partie: Goldene Regeln',
        es: 'Apertura Italiana: Reglas de oro',
      },
      lesson: {
        zh: '完美的少儿开局范本：占中心（e4/d4）、快出马象、及时王车易位保护国王！',
        ja: '子どもに最適な教科書序盤：中央支配・ナイトとビショップ展開・早めのキャスリング！',
        en: 'Textbook opening fundamentals: control the center, develop Knights & Bishops, and castle early!',
        fr: 'Le modèle idéal pour débuter : contrôler le centre, sortir Cavaliers et Fous, et roquer vite !',
        de: 'Perfekte Eröffnungs-Grundlagen: Zentrum besetzen, Figuren entwickeln und früh rochieren!',
        es: 'El modelo perfecto para niños: domina el centro, saca Caballos y Alfiles, ¡y enroca pronto!',
      },
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. O-O O-O',
    },

    // =========================================================
    // 3. Historic Brilliancies for Kids (历史传奇名局)
    // =========================================================
    {
      id: 'c07_opera_game',
      category: 'brilliancy',
      difficulty: 2,
      year: '1858',
      white: 'Paul Morphy',
      black: 'Duke Karl & Count Isouard',
      result: '1-0',
      title: {
        zh: '巴黎歌剧院名局（莫菲 1858）',
        ja: 'オペラ座の対局（モーフィー 1858年）',
        en: 'The Opera Game (Morphy, 1858)',
        fr: "La Partie de l'Opéra (Morphy, 1858)",
        de: 'Die Opernpartie (Morphy, 1858)',
        es: 'La Partida de la Ópera (Morphy, 1858)',
      },
      lesson: {
        zh: '世界公认「最适合孩子的教学第一名局」：每一手都在出子、牵制、最后华丽弃后绝杀！',
        ja: '世界一の教育的名局！すべての駒を素早く働かせ、最後は華麗なクイーン捨てでチェックメイト！',
        en: 'The #1 teaching masterpiece of all time: rapid development, pins, and a royal Queen sacrifice mate!',
        fr: "Le chef-d'œuvre pédagogique n°1 : développement rapide, clouages et sacrifice final de la Dame !",
        de: 'Die beste Lehrpartie der Schachgeschichte: Tempo, Fesselungen und ein geniales Damenopfer!',
        es: 'La obra maestra n.º 1 para enseñar ajedrez: desarrollo veloz, clavadas y sacrificio de Dama.',
      },
      pgn: '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
    },
    {
      id: 'c08_reti_tartakower',
      category: 'brilliancy',
      difficulty: 2,
      year: '1910',
      white: 'Richard Réti',
      black: 'Savielly Tartakower',
      result: '1-0',
      title: {
        zh: '11 步弃后双将绝杀（雷蒂 1910）',
        ja: '11手のクイーン捨て両王手メイト（レティ 1910年）',
        en: '11-Move Double-Check Brilliancy (Réti, 1910)',
        fr: 'Brillant échec double en 11 coups (Réti, 1910)',
        de: 'Geniales Doppelschach-Matt in 11 (Réti, 1910)',
        es: 'Jaque doble brillante en 11 jugadas (Réti, 1910)',
      },
      lesson: {
        zh: '超震撼的「双将」威力教学！第 9 步弃后，第 10 步白象与白车同时将军，黑王无路可逃！',
        ja: '「両王手（ダブルチェック）」のすごさを体感！9手目クイーン捨てから11手目で鮮やか詰み！',
        en: 'Feel the magic of Double Check! After 9. Qd8+ Kxd8, 10. Bg5+ attacks with Bishop AND Rook at once!',
        fr: "Découvrez la puissance de l'échec double : après 9. Dd8+, 10. Fg5+ attaque avec Fou et Tour à la fois !",
        de: 'Erlebe die Magie des Doppelschachs: Nach 9. Dd8+ greifen Läufer und Turm gleichzeitig an!',
        es: '¡Descubre la magia del jaque doble! Tras 9. Dd8+, 10. Ag5+ ataca con Alfil y Torre a la vez.',
      },
      pgn: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Qd3 e5 6. dxe5 Qa5+ 7. Bd2 Qxe5 8. O-O-O Nxe4 9. Qd8+ Kxd8 10. Bg5+ Kc7 11. Bd8# 1-0',
    },
    {
      id: 'c09_immortal_game',
      category: 'brilliancy',
      difficulty: 3,
      year: '1851',
      white: 'Adolf Anderssen',
      black: 'Lionel Kieseritzky',
      result: '1-0',
      title: {
        zh: '不朽名局：连弃双车一后绝杀（1851）',
        ja: '不滅の対局：両ルーク＆クイーン捨て（1851年）',
        en: 'The Immortal Game (Anderssen, 1851)',
        fr: 'La Partie Immortelle (Anderssen, 1851)',
        de: 'Die Unsterbliche Partie (Anderssen, 1851)',
        es: 'La Partida Inmortal (Anderssen, 1851)',
      },
      lesson: {
        zh: '国际象棋史上最浪漫的传奇！白方连续牺牲两座城堡和皇后，用仅剩的三枚轻子完成绝杀！',
        ja: 'チェス史上最もロマンチックな伝説！ルーク2つとクイーンを全部捨てて華麗に詰ませる！',
        en: 'The most romantic legend in chess: White sacrifices BOTH Rooks and the Queen to mate with 3 minor pieces!',
        fr: 'La plus belle légende : les Blancs sacrifient leurs deux Tours et la Dame pour mater avec 3 pièces !',
        de: 'Die romantischste Legende: Weiß opfert beide Türme und die Dame zum Matt mit drei Leichtfiguren!',
        es: 'La leyenda más famosa: las blancas sacrifican ambas Torres y la Dama para dar mate con 3 piezas.',
      },
      pgn: '1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0',
    },

    // =========================================================
    // 4. Essential Kids Openings (少儿必学经典开局)
    // =========================================================
    {
      id: 'c10_ruy_lopez',
      category: 'openings',
      difficulty: 2,
      year: 'Opening',
      white: 'White',
      black: 'Black',
      result: '*',
      title: {
        zh: '西班牙开局（世界冠军最爱）',
        ja: 'ルイ・ロペス（スペイン定跡）',
        en: 'Ruy Lopez (Spanish Opening)',
        fr: 'Partie Espagnole (Ruy Lopez)',
        de: 'Spanische Partie (Ruy Lopez)',
        es: 'Apertura Española (Ruy López)',
      },
      lesson: {
        zh: '500 年长盛不衰的王牌开局！白象牵制 c6 骑士间接施压中心，布局扎实易上手。',
        ja: '500年以上愛される王道定跡！Bb5 で中央の e5 への圧力を高める本格派の構え。',
        en: 'Played by World Champions for 500 years! Bb5 puts classic pressure on e5 and builds a strong center.',
        fr: 'Jouée par les champions depuis 500 ans ! Fb5 met la pression sur le centre avec élégance.',
        de: 'Seit 500 Jahren beliebt bei Weltmeistern! Lb5 baut klassischen Druck im Zentrum auf.',
        es: 'Favorita de campeones por 500 años: Ab5 presiona el centro con gran solidez.',
      },
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3',
    },
    {
      id: 'c11_queens_gambit',
      category: 'openings',
      difficulty: 2,
      year: 'Opening',
      white: 'White',
      black: 'Black',
      result: '*',
      title: {
        zh: '后翼弃兵（中心掌控典范）',
        ja: 'クイーンズ・ギャンビット',
        en: "Queen's Gambit Declined",
        fr: 'Gambit Dame Refusé',
        de: 'Abgelehntes Damengambit',
        es: 'Gambito de Dama Rehusado',
      },
      lesson: {
        zh: '用 c4 小兵挑战黑方中心 d5 兵！既稳健又充满战略力量，适合喜欢稳扎稳打的小棋手。',
        ja: 'c4 ポーンで中央 d5 に挑む堅実＆力強い定跡。じっくり戦いたい子におすすめ！',
        en: 'Challenge Black’s d5 pawn with c4! Solid, strategic, and famous for dominating the center.',
        fr: 'Défiez le pion d5 avec c4 ! Une ouverture solide et stratégique pour dominer le centre.',
        de: 'Fordere den d5-Bauern mit c4 heraus! Solide, strategisch und stark im Zentrum.',
        es: 'Desafía el peón d5 con c4: apertura sólida y estratégica para controlar el centro.',
      },
      pgn: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5',
    },
    {
      id: 'c12_sicilian_open',
      category: 'openings',
      difficulty: 3,
      year: 'Opening',
      white: 'White',
      black: 'Black',
      result: '*',
      title: {
        zh: '西西里防御（快节奏对攻名阵）',
        ja: 'シシリアン・ディフェンス',
        en: 'Sicilian Defense (Najdorf Setup)',
        fr: 'Défense Sicilienne (Ouverte)',
        de: 'Sizilianische Verteidigung',
        es: 'Defensa Siciliana (Abierta)',
      },
      lesson: {
        zh: '黑方不对称应招 1...c5 争夺中心！双方常异侧易位展开刺激的左右翼对攻大战。',
        ja: '1...c5 で非対称の戦いに挑む人気定跡！お互いに反対側へキャスリングする白熱の攻め合い。',
        en: 'Black fights asymmetrically with 1...c5, often sparking exciting opposite-side castling attacks!',
        fr: 'Les Noirs contre-attaquent avec 1...c5, menant souvent à des attaques spectaculaires sur ailes opposées !',
        de: 'Schwarz kämpft asymmetrisch mit 1...c5 — oft mit spannenden Angriffen auf entgegengesetzten Flügeln!',
        es: 'Las negras luchan con 1...c5, creando emocionantes ataques con enroques opuestos.',
      },
      pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O',
    },
  ];

  // Opening starters used by Random Game Generator so random games feel authentic and educational
  const RANDOM_OPENING_SEEDS = [
    { name: 'Italian Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
    { name: 'Two Knights', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
    { name: 'Scotch Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'] },
    { name: 'Ruy Lopez', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6'] },
    { name: 'Sicilian Defense', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3'] },
    { name: 'French Defense', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'] },
    { name: 'Caro-Kann', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4'] },
    { name: "Queen's Gambit", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'] },
    { name: 'London System', moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3'] },
    { name: 'King’s Indian', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'] },
  ];

  function cleanTagValue(v, fallback) {
    return String(v || fallback || '')
      .replace(/["\r\n]+/g, ' ')
      .trim();
  }

  function looksLikeFEN(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed || trimmed.includes('\n')) return false;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 4 || parts.length > 6) return false;
    if (parts[0].split('/').length !== 8) return false;
    if (parts[1] !== 'w' && parts[1] !== 'b') return false;
    return /^[pnbrqkPNBRQK1-8/]+$/.test(parts[0]);
  }

  function validateCustomFEN(fen) {
    const raw = String(fen || '').trim();
    if (!raw) return { ok: true, fen: ChessEngine.INITIAL_FEN };
    let engine;
    try {
      engine = new ChessEngine();
      engine.loadFEN(raw);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Invalid FEN' };
    }

    let wKings = 0;
    let bKings = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.board[r][c];
        if (!p) continue;
        if (p.type === 'k') {
          if (p.color === 'w') wKings++;
          else bKings++;
        }
        if (p.type === 'p' && (r === 0 || r === 7)) {
          return { ok: false, error: 'Pawns cannot stand on rank 1 or rank 8' };
        }
      }
    }
    if (wKings !== 1 || bKings !== 1) {
      return { ok: false, error: 'Board must have exactly one White King and one Black King' };
    }
    const opponent = engine.turn === 'w' ? 'b' : 'w';
    if (engine.isInCheck(opponent)) {
      return { ok: false, error: 'Opponent King cannot already be in check before your move' };
    }
    return { ok: true, fen: engine.toFEN() };
  }

  function stripCommentsAndVariations(body) {
    let out = '';
    let braceDepth = 0;
    let parenDepth = 0;
    let inLineComment = false;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (inLineComment) {
        if (ch === '\n' || ch === '\r') {
          inLineComment = false;
          out += ' ';
        }
        continue;
      }
      if (braceDepth > 0) {
        if (ch === '}') {
          braceDepth--;
          out += ' ';
        }
        continue;
      }
      if (parenDepth > 0) {
        if (ch === '(') parenDepth++;
        else if (ch === ')') {
          parenDepth--;
          if (parenDepth === 0) out += ' ';
        }
        continue;
      }
      if (ch === ';') {
        inLineComment = true;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '(') {
        parenDepth++;
      } else {
        out += ch;
      }
    }
    return out;
  }

  function resolveMoveToken(engine, rawToken) {
    let token = String(rawToken || '').trim();
    if (!token) return null;

    // Normalize check/mate/annotation suffixes
    token = token.replace(/[+#!?]+$/g, '').trim();
    if (!token) return null;

    const legal = engine.getAllLegalMoves(engine.turn);

    // 1. Castling (O-O, O-O-O, 0-0, 0-0-0)
    const castleNorm = token.replace(/0/g, 'O').toUpperCase();
    if (castleNorm === 'O-O' || castleNorm === 'OO') {
      return legal.find((m) => m.isCastle === 'K') || null;
    }
    if (castleNorm === 'O-O-O' || castleNorm === 'OOO') {
      return legal.find((m) => m.isCastle === 'Q') || null;
    }

    // 2. Coordinate / UCI notation ("e2e4", "e2-e4", "e7e8q", "e7e8=Q")
    const uciMatch = /^([a-h][1-8])[-x]?([a-h][1-8])(?:=?([qrbnQRBN]))?$/.exec(token);
    if (uciMatch) {
      const from = ChessEngine.algebraicToCoord(uciMatch[1]);
      const to = ChessEngine.algebraicToCoord(uciMatch[2]);
      const promo = uciMatch[3] ? uciMatch[3].toLowerCase() : null;
      const hit = legal.find(
        (m) =>
          m.from.row === from.row &&
          m.from.col === from.col &&
          m.to.row === to.row &&
          m.to.col === to.col &&
          (!m.promotion || m.promotion === (promo || 'q'))
      );
      if (hit) return hit;
    }

    // 3. Standard Algebraic Notation (SAN): e.g. Nf3, exd5, Nbd7, R1e2, e8=Q, Bxe5
    const sanMatch = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBNqrbn]))?$/.exec(token);
    if (!sanMatch) return null;

    const pieceType = sanMatch[1] ? sanMatch[1].toLowerCase() : 'p';
    const disambigFile = sanMatch[2] ? ChessEngine.FILES.indexOf(sanMatch[2]) : -1;
    const disambigRank = sanMatch[3] ? 8 - parseInt(sanMatch[3], 10) : -1;
    const dest = ChessEngine.algebraicToCoord(sanMatch[4]);
    const promo = sanMatch[5] ? sanMatch[5].toLowerCase() : null;
    if (!dest) return null;

    const candidates = legal.filter((m) => {
      if (m.piece.type !== pieceType) return false;
      if (m.to.row !== dest.row || m.to.col !== dest.col) return false;
      if (disambigFile >= 0 && m.from.col !== disambigFile) return false;
      if (disambigRank >= 0 && m.from.row !== disambigRank) return false;
      if (m.promotion) {
        return m.promotion === (promo || 'q');
      }
      return !promo;
    });

    return candidates.length === 1 ? candidates[0] : candidates[0] || null;
  }

  function parsePGN(rawText, overrideStartFen) {
    const text = String(rawText || '').trim();
    if (!text) {
      return { ok: false, error: 'Empty PGN / FEN input' };
    }

    // Direct FEN paste support
    if (!overrideStartFen && looksLikeFEN(text)) {
      const check = validateCustomFEN(text);
      if (!check.ok) return { ok: false, error: check.error };
      return {
        ok: true,
        headers: { Event: 'Custom Position', FEN: check.fen, SetUp: '1', Result: '*' },
        title: 'Custom Position',
        white: '',
        black: '',
        date: '',
        result: '*',
        initialFen: check.fen,
        moves: [],
        sanMoves: [],
        finalFen: check.fen,
      };
    }

    // Extract PGN tag pairs
    const headers = Object.create(null);
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const bodyLines = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const tagMatch = /^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]$/.exec(line);
      if (tagMatch) {
        headers[tagMatch[1]] = tagMatch[2].replace(/\\"/g, '"').trim();
      } else {
        bodyLines.push(line);
      }
    }

    const startFen = overrideStartFen || headers.FEN || ChessEngine.INITIAL_FEN;
    const fenCheck = validateCustomFEN(startFen);
    if (!fenCheck.ok) {
      return { ok: false, error: fenCheck.error };
    }

    const engine = new ChessEngine(fenCheck.fen);
    const cleaned = stripCommentsAndVariations(bodyLines.join(' '));
    // Split tokens while separating glued move numbers like "1.e4" or "12...Nf6"
    const rawTokens = cleaned
      .replace(/(\d+)\.+/g, ' $1. ')
      .split(/\s+/)
      .filter(Boolean);

    const moves = [];
    const sanMoves = [];
    let detectedResult = headers.Result || '*';

    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      if (/^\d+\.?$/.test(tok) || /^\.{2,}$/.test(tok) || /^\$\d+$/.test(tok)) {
        continue;
      }
      if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
        detectedResult = tok;
        break;
      }

      const resolved = resolveMoveToken(engine, tok);
      if (!resolved) {
        return {
          ok: false,
          error: `Illegal or unrecognized move #${moves.length + 1}: "${tok}"`,
          badToken: tok,
          badPly: moves.length + 1,
        };
      }
      const san = formatMoveToSAN(engine, resolved);
      const rec = engine.applyLegalMove(resolved);
      if (!rec) {
        return { ok: false, error: `Failed to apply move "${tok}"`, badToken: tok };
      }
      moves.push({
        fr: resolved.from.row,
        fc: resolved.from.col,
        tr: resolved.to.row,
        tc: resolved.to.col,
        p: resolved.promotion || null,
      });
      sanMoves.push(san);
    }

    const status = engine.getGameStatus();
    if (detectedResult === '*' && status.isOver) {
      if (status.winner === 'w') detectedResult = '1-0';
      else if (status.winner === 'b') detectedResult = '0-1';
      else detectedResult = '1/2-1/2';
    }

    const cleanName = (val) => (val && val !== '?' && val !== '??' ? val : '');
    const title =
      cleanName(headers.Event) ||
      cleanName(headers.Opening) ||
      (cleanName(headers.White) && cleanName(headers.Black)
        ? `${cleanName(headers.White)} vs ${cleanName(headers.Black)}`
        : '');

    return {
      ok: true,
      headers,
      title,
      white: cleanName(headers.White),
      black: cleanName(headers.Black),
      date: cleanName(headers.Date),
      result: detectedResult,
      initialFen: fenCheck.fen,
      moves,
      sanMoves,
      finalFen: engine.toFEN(),
    };
  }

  function parseMultiPGN(rawText, maxGames) {
    const cap = Math.max(1, Math.min(50, maxGames || 30));
    const text = String(rawText || '').trim();
    if (!text) return [];
    if (looksLikeFEN(text)) {
      const single = parsePGN(text);
      return single.ok ? [single] : [];
    }

    // Split on blank line followed by a PGN header tag `[Event ...]` (or any `[Tag "..."]` after moves)
    const normalized = text.replace(/\r\n?/g, '\n');
    const chunks = [];
    const lines = normalized.split('\n');
    let cur = [];
    let sawMoveLine = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      const isTag = /^\[[A-Za-z0-9_]+\s+"/.test(trimmed);
      if (isTag && sawMoveLine && cur.length > 0) {
        chunks.push(cur.join('\n').trim());
        cur = [line];
        sawMoveLine = false;
      } else {
        cur.push(line);
        if (trimmed && !isTag) sawMoveLine = true;
      }
    }
    if (cur.length > 0) {
      const tail = cur.join('\n').trim();
      if (tail) chunks.push(tail);
    }

    const parsed = [];
    for (let i = 0; i < chunks.length && parsed.length < cap; i++) {
      const res = parsePGN(chunks[i]);
      if (res.ok && (res.moves.length > 0 || res.initialFen !== ChessEngine.INITIAL_FEN)) {
        parsed.push(res);
      }
    }
    return parsed;
  }

  function formatMoveToSAN(beforeEngine, move) {
    let san = '';
    if (move.isCastle === 'K') {
      san = 'O-O';
    } else if (move.isCastle === 'Q') {
      san = 'O-O-O';
    } else {
      const fromFile = ChessEngine.FILES[move.from.col];
      const fromRank = String(8 - move.from.row);
      const toStr = ChessEngine.coordToAlgebraic(move.to.row, move.to.col);
      if (move.piece.type === 'p') {
        if (move.captured) san += `${fromFile}x`;
        san += toStr;
      } else {
        san += move.piece.type.toUpperCase();
        const peers = beforeEngine
          .getAllLegalMoves(move.piece.color)
          .filter(
            (m) =>
              m.piece.type === move.piece.type &&
              m.to.row === move.to.row &&
              m.to.col === move.to.col &&
              (m.from.row !== move.from.row || m.from.col !== move.from.col)
          );
        if (peers.length > 0) {
          const sameFile = peers.some((m) => m.from.col === move.from.col);
          const sameRank = peers.some((m) => m.from.row === move.from.row);
          if (!sameFile) san += fromFile;
          else if (!sameRank) san += fromRank;
          else san += fromFile + fromRank;
        }
        if (move.captured) san += 'x';
        san += toStr;
      }
      if (move.promotion) san += `=${move.promotion.toUpperCase()}`;
    }

    // Check if move delivers check or checkmate using a quick temporary probe
    const probe = beforeEngine.clone();
    const rec = probe.makeMove(move.from.row, move.from.col, move.to.row, move.to.col, move.promotion || null);
    if (rec) {
      if (rec.givesCheckmate) san += '#';
      else if (rec.givesCheck) san += '+';
    }
    return san;
  }

  function buildMoveTextFromMoves(initialFen, moves) {
    const startFen = initialFen || ChessEngine.INITIAL_FEN;
    const eng = new ChessEngine(startFen);
    const tokens = [];
    const list = Array.isArray(moves) ? moves : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const legal = eng
        .getLegalMovesForSquare(m.fr, m.fc)
        .find((c) => c.to.row === m.tr && c.to.col === m.tc && (!c.promotion || c.promotion === (m.p || 'q')));
      if (!legal) break;
      const moveNum = eng.fullMoveNumber;
      const side = eng.turn;
      const san = formatMoveToSAN(eng, legal);
      if (side === 'w') tokens.push(`${moveNum}. ${san}`);
      else if (i === 0) tokens.push(`${moveNum}... ${san}`);
      else tokens.push(san);
      eng.applyLegalMove(legal);
    }
    return tokens.join(' ');
  }

  function buildPGN(record) {
    const rec = record || {};
    const startFen = rec.initialFen || ChessEngine.INITIAL_FEN;
    const isCustom = startFen !== ChessEngine.INITIAL_FEN;
    const result = rec.result || '*';
    const now = new Date();
    const fallbackDate = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

    const headers = [
      `[Event "${cleanTagValue(rec.title, 'Family Chess')}"]`,
      `[Site "https://chess.iduqian.com"]`,
      `[Date "${cleanTagValue(rec.date, fallbackDate)}"]`,
      `[White "${cleanTagValue(rec.white, 'White')}"]`,
      `[Black "${cleanTagValue(rec.black, 'Black')}"]`,
      `[Result "${cleanTagValue(result, '*')}"]`,
    ];
    if (isCustom) {
      headers.push(`[SetUp "1"]`);
      headers.push(`[FEN "${cleanTagValue(startFen, ChessEngine.INITIAL_FEN)}"]`);
    }

    const moveText = buildMoveTextFromMoves(startFen, rec.moves || []);
    const body = moveText ? `${moveText} ${result}` : result;
    return `${headers.join('\n')}\n\n${body}\n`;
  }

  function generateRandomGame(opts) {
    const options = opts || {};
    const style = options.style === 'tactical' || options.style === 'balanced' ? options.style : 'opening';
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;

    const eng = new ChessEngine();
    const moves = [];
    const sanMoves = [];

    // 1. Seed with a random classic opening (for 'opening' and 'balanced', or short seed for 'tactical')
    const seed = RANDOM_OPENING_SEEDS[Math.floor(rng() * RANDOM_OPENING_SEEDS.length)];
    const seedCount =
      style === 'tactical'
        ? Math.min(4, seed.moves.length)
        : Math.min(seed.moves.length, 4 + Math.floor(rng() * Math.max(1, seed.moves.length - 3)));

    for (let i = 0; i < seedCount; i++) {
      const m = resolveMoveToken(eng, seed.moves[i]);
      if (!m) break;
      const san = formatMoveToSAN(eng, m);
      eng.applyLegalMove(m);
      moves.push({ fr: m.from.row, fc: m.from.col, tr: m.to.row, tc: m.to.col, p: m.promotion || null });
      sanMoves.push(san);
    }

    // 2. Continue playing realistic, exciting moves with scored top-K selection
    const targetPlies =
      style === 'tactical'
        ? 18 + Math.floor(rng() * 10)
        : style === 'balanced'
          ? 24 + Math.floor(rng() * 12)
          : 16 + Math.floor(rng() * 8);

    const pieceVal = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

    while (moves.length < targetPlies) {
      const status = eng.getGameStatus();
      if (status.isOver) break;
      const legal = eng.getAllLegalMoves(eng.turn);
      if (legal.length === 0) break;

      const side = eng.turn;
      const scored = legal.map((m) => {
        const undo = eng.makeSearchMove(m);
        let score =
          ChessAI && typeof ChessAI.evaluateBoard === 'function'
            ? ChessAI.evaluateBoard(eng, side)
            : 0;
        const oppInCheck = eng.isInCheck(eng.turn);
        const oppMoves = oppInCheck ? eng.getAllLegalMoves(eng.turn).length : 1;
        eng.unmakeSearchMove(m, undo);

        if (oppInCheck && oppMoves === 0) score += 50000;
        else if (oppInCheck) score += style === 'tactical' ? 95 : 40;
        if (m.captured) {
          score += (pieceVal[m.captured.type] || 0) * (style === 'tactical' ? 0.35 : 0.15);
        }
        if (m.isCastle) score += 65;
        score += (rng() - 0.5) * (style === 'balanced' ? 45 : 85);
        return { move: m, score };
      });

      scored.sort((a, b) => b.score - a.score);
      // Always play immediate checkmate if available; else sample from top 3–4 reasonable candidates
      const topPool = scored[0].score > 20000 ? [scored[0]] : scored.slice(0, style === 'balanced' ? 3 : 4);
      const weights = topPool.map((_, idx) => Math.pow(0.55, idx));
      const totalW = weights.reduce((a, b) => a + b, 0);
      let r = rng() * totalW;
      let chosen = topPool[0].move;
      for (let i = 0; i < topPool.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          chosen = topPool[i].move;
          break;
        }
      }

      const san = formatMoveToSAN(eng, chosen);
      eng.applyLegalMove(chosen);
      moves.push({
        fr: chosen.from.row,
        fc: chosen.from.col,
        tr: chosen.to.row,
        tc: chosen.to.col,
        p: chosen.promotion || null,
      });
      sanMoves.push(san);
    }

    const finalStatus = eng.getGameStatus();
    let result = '*';
    if (finalStatus.isOver) {
      if (finalStatus.winner === 'w') result = '1-0';
      else if (finalStatus.winner === 'b') result = '0-1';
      else result = '1/2-1/2';
    }

    return {
      ok: true,
      style,
      openingName: seed.name,
      initialFen: ChessEngine.INITIAL_FEN,
      moves,
      sanMoves,
      result,
      finalFen: eng.toFEN(),
    };
  }

  function getClassicText(game, field, lang) {
    if (!game || !game[field]) return '';
    const map = game[field];
    return map[lang] || map.en || map.zh || '';
  }

  // =========================================================
  // Daily Play-Time Statistics & Analysis Engine (Pure UMD)
  // =========================================================
  const MAX_SINGLE_MOVE_GAP_MS = 5 * 60 * 1000; // 5 min cap prevents overnight idle inflation

  function toLocalDateKey(tsOrDate) {
    let d;
    if (tsOrDate instanceof Date) {
      d = tsOrDate;
    } else if (typeof tsOrDate === 'number' && Number.isFinite(tsOrDate) && tsOrDate > 0) {
      d = new Date(tsOrDate);
    } else if (typeof tsOrDate === 'string') {
      const m = tsOrDate.trim().match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
      if (m) {
        return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
      }
      const parsed = Date.parse(tsOrDate);
      d = Number.isFinite(parsed) ? new Date(parsed) : new Date();
    } else {
      d = new Date();
    }
    if (Number.isNaN(d.getTime())) d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function parseDateKeyToLocalDate(dateKey) {
    const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return new Date();
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  }

  function addLocalDays(dateKey, deltaDays) {
    const d = parseDateKeyToLocalDate(dateKey);
    d.setDate(d.getDate() + (Number(deltaDays) || 0));
    return toLocalDateKey(d);
  }

  function diffDateKeysDays(earlierKey, laterKey) {
    const a = parseDateKeyToLocalDate(earlierKey);
    const b = parseDateKeyToLocalDate(laterKey);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function isSelfPlayedRecord(rec) {
    if (!rec || typeof rec !== 'object') return false;
    return !rec.source || rec.source === 'self' || rec.source === 'saved';
  }

  function isCompletedRecord(rec) {
    if (!rec || typeof rec !== 'object') return false;
    if (typeof rec.completed === 'boolean') return rec.completed;
    return rec.result === '1-0' || rec.result === '0-1' || rec.result === '1/2-1/2';
  }

  function normalizeModeKey(gameMode) {
    if (gameMode === 'teach' || gameMode === 'ai' || gameMode === 'pvp' || gameMode === 'lan') {
      return gameMode;
    }
    return 'other';
  }

  /**
   * Computes exact or safely-bounded active play duration for a saved game record,
   * split by local calendar day (`YYYY-MM-DD -> ms`) so multi-day resumed games
   * attribute each day's practice time accurately.
   */
  function estimateRecordDuration(rec) {
    const empty = { totalMs: 0, dailyMsMap: {}, primaryDateKey: '' };
    if (!rec || typeof rec !== 'object') return empty;

    const startTs = Number(rec.startedAt) || Number(rec.updatedAt) || 0;
    const endTs = Number(rec.endedAt) || Number(rec.updatedAt) || startTs;
    let primaryDateKey = startTs > 0 ? toLocalDateKey(startTs) : '';
    if (!primaryDateKey && rec.date) {
      const m = String(rec.date).trim().match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
      if (m) primaryDateKey = `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
    }

    // 1. Exact per-day active duration buckets (recorded live on move/resume)
    if (rec.dailyActiveMs && typeof rec.dailyActiveMs === 'object') {
      const dailyMsMap = {};
      let totalMs = 0;
      const keys = Object.keys(rec.dailyActiveMs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
        const v = Math.max(0, Math.round(Number(rec.dailyActiveMs[k]) || 0));
        if (v > 0) {
          dailyMsMap[k] = v;
          totalMs += v;
        }
      }
      if (totalMs > 0) {
        if (!primaryDateKey) primaryDateKey = Object.keys(dailyMsMap).sort()[0];
        return { totalMs, dailyMsMap, primaryDateKey };
      }
    }

    // 2. Single-game active duration field
    const activeMs = Math.round(Number(rec.activeDurationMs) || 0);
    if (activeMs > 0 && primaryDateKey) {
      return { totalMs: activeMs, dailyMsMap: { [primaryDateKey]: activeMs }, primaryDateKey };
    }

    // 3. Backward-compatible wall-clock calculation for legacy records (with overnight-idle guard)
    if (!primaryDateKey) return empty;
    const movesLen = Array.isArray(rec.moves) ? rec.moves.length : 0;
    const rawSpan = startTs > 0 && endTs >= startTs ? endTs - startTs : 0;
    const maxSaneMs = Math.max(300000, movesLen * 180000); // Cap at >= 5 min or 3 min/ply
    let safeMs = 0;
    if (rawSpan > 0) {
      safeMs = Math.min(rawSpan, maxSaneMs);
    } else if (movesLen > 0) {
      safeMs = movesLen * 4000;
    }
    const dailyMsMap = safeMs > 0 ? { [primaryDateKey]: safeMs } : {};
    return { totalMs: safeMs, dailyMsMap, primaryDateKey };
  }

  function recordMatchesDateKey(rec, dateKey) {
    if (!rec || !dateKey) return false;
    const dur = estimateRecordDuration(rec);
    if (dur.dailyMsMap && dur.dailyMsMap[dateKey] > 0) return true;
    return dur.primaryDateKey === dateKey;
  }

  function analyzeDailyPlayStats(records, options) {
    const opts = options || {};
    const validRanges = ['7d', '14d', '30d', 'all'];
    const range = validRanges.includes(opts.range) ? opts.range : '7d';
    const includeExternal = Boolean(opts.includeExternal);
    const nowTs = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const todayKey = toLocalDateKey(nowTs);
    const yesterdayKey = addLocalDays(todayKey, -1);

    const sourceList = Array.isArray(records) ? records : [];
    const filtered = includeExternal ? sourceList : sourceList.filter(isSelfPlayedRecord);

    const allDaysMap = Object.create(null);
    const ensureDay = (dk) => {
      if (!allDaysMap[dk]) {
        const dObj = parseDateKeyToLocalDate(dk);
        allDaysMap[dk] = {
          dateKey: dk,
          label: dk.slice(5),
          weekday: dObj.getDay(),
          isToday: dk === todayKey,
          durationMs: 0,
          games: 0,
          completed: 0,
          moves: 0,
          modes: { teach: 0, ai: 0, pvp: 0, lan: 0, other: 0 },
          modeDurationMs: { teach: 0, ai: 0, pvp: 0, lan: 0, other: 0 },
          aiCostUsd: 0,
          aiTokens: 0,
          recordIds: [],
        };
      }
      return allDaysMap[dk];
    };

    for (let i = 0; i < filtered.length; i++) {
      const rec = filtered[i];
      if (!rec || typeof rec !== 'object') continue;
      const dur = estimateRecordDuration(rec);
      const primaryKey = dur.primaryDateKey;
      if (!primaryKey) continue;

      const modeKey = normalizeModeKey(rec.gameMode);
      const movesLen = Array.isArray(rec.moves) ? rec.moves.length : 0;
      const done = isCompletedRecord(rec);
      const aiCost = rec.aiUsage && Number.isFinite(Number(rec.aiUsage.costUsd)) ? Math.max(0, Number(rec.aiUsage.costUsd)) : 0;
      const aiTok = rec.aiUsage && Number.isFinite(Number(rec.aiUsage.totalTokens)) ? Math.max(0, Math.round(Number(rec.aiUsage.totalTokens))) : 0;

      // Attribute game count, moves, completion & AI spend to the game's primary date
      const pBucket = ensureDay(primaryKey);
      pBucket.games += 1;
      if (done) pBucket.completed += 1;
      pBucket.moves += movesLen;
      pBucket.modes[modeKey] += 1;
      pBucket.aiCostUsd = Number((pBucket.aiCostUsd + aiCost).toFixed(8));
      pBucket.aiTokens += aiTok;
      if (rec.id && !pBucket.recordIds.includes(rec.id)) {
        pBucket.recordIds.push(rec.id);
      }

      // Attribute play duration across the exact day(s) played
      const dayKeys = Object.keys(dur.dailyMsMap);
      for (let j = 0; j < dayKeys.length; j++) {
        const dk = dayKeys[j];
        const ms = dur.dailyMsMap[dk] || 0;
        if (ms <= 0) continue;
        const b = ensureDay(dk);
        b.durationMs += ms;
        b.modeDurationMs[modeKey] += ms;
        if (rec.id && !b.recordIds.includes(rec.id)) {
          b.recordIds.push(rec.id);
        }
      }
    }

    // All-time streaks across active dates (games > 0 or durationMs > 0)
    const allActiveKeys = Object.keys(allDaysMap)
      .filter((dk) => allDaysMap[dk].games > 0 || allDaysMap[dk].durationMs > 0)
      .sort();
    const activeSet = new Set(allActiveKeys);

    let bestStreakDays = 0;
    let runStreak = 0;
    let prevKey = '';
    for (let i = 0; i < allActiveKeys.length; i++) {
      const dk = allActiveKeys[i];
      if (prevKey && diffDateKeysDays(prevKey, dk) === 1) {
        runStreak += 1;
      } else {
        runStreak = 1;
      }
      if (runStreak > bestStreakDays) bestStreakDays = runStreak;
      prevKey = dk;
    }

    let currentStreakDays = 0;
    let cursor = activeSet.has(todayKey) ? todayKey : activeSet.has(yesterdayKey) ? yesterdayKey : '';
    while (cursor && activeSet.has(cursor)) {
      currentStreakDays += 1;
      cursor = addLocalDays(cursor, -1);
    }

    // Build chronological timeline for the selected range
    let timelineKeys = [];
    if (range === '7d' || range === '14d' || range === '30d') {
      const span = range === '7d' ? 7 : range === '14d' ? 14 : 30;
      for (let offset = -(span - 1); offset <= 0; offset++) {
        timelineKeys.push(addLocalDays(todayKey, offset));
      }
    } else {
      // 'all'
      if (allActiveKeys.length === 0) {
        for (let offset = -6; offset <= 0; offset++) {
          timelineKeys.push(addLocalDays(todayKey, offset));
        }
      } else {
        const earliest = allActiveKeys[0];
        const latest = allActiveKeys[allActiveKeys.length - 1] > todayKey ? allActiveKeys[allActiveKeys.length - 1] : todayKey;
        const totalSpan = diffDateKeysDays(earliest, latest) + 1;
        if (totalSpan <= 45) {
          const paddedStart = totalSpan < 7 ? addLocalDays(latest, -6) : earliest;
          const spanDays = diffDateKeysDays(paddedStart, latest) + 1;
          for (let i = 0; i < spanDays; i++) {
            timelineKeys.push(addLocalDays(paddedStart, i));
          }
        } else {
          // Very wide historical span: keep all active days + today chronologically
          const set = new Set(allActiveKeys);
          set.add(todayKey);
          timelineKeys = Array.from(set).sort();
        }
      }
    }

    const days = timelineKeys.map((dk) => {
      if (allDaysMap[dk]) return allDaysMap[dk];
      const dObj = parseDateKeyToLocalDate(dk);
      return {
        dateKey: dk,
        label: dk.slice(5),
        weekday: dObj.getDay(),
        isToday: dk === todayKey,
        durationMs: 0,
        games: 0,
        completed: 0,
        moves: 0,
        modes: { teach: 0, ai: 0, pvp: 0, lan: 0, other: 0 },
        modeDurationMs: { teach: 0, ai: 0, pvp: 0, lan: 0, other: 0 },
        aiCostUsd: 0,
        aiTokens: 0,
        recordIds: [],
      };
    });

    const modeBreakdown = {
      teach: { games: 0, durationMs: 0 },
      ai: { games: 0, durationMs: 0 },
      pvp: { games: 0, durationMs: 0 },
      lan: { games: 0, durationMs: 0 },
      other: { games: 0, durationMs: 0 },
    };

    let totalDurationMs = 0;
    let totalGames = 0;
    let completedGames = 0;
    let totalMoves = 0;
    let activeDays = 0;
    let peakDay = null;
    let totalAiCostUsd = 0;
    let totalAiTokens = 0;

    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      totalDurationMs += d.durationMs;
      totalGames += d.games;
      completedGames += d.completed;
      totalMoves += d.moves;
      totalAiCostUsd = Number((totalAiCostUsd + d.aiCostUsd).toFixed(8));
      totalAiTokens += d.aiTokens;
      if (d.games > 0 || d.durationMs > 0) {
        activeDays += 1;
        if (!peakDay || d.durationMs > peakDay.durationMs || (d.durationMs === peakDay.durationMs && d.games > peakDay.games)) {
          peakDay = { dateKey: d.dateKey, label: d.label, durationMs: d.durationMs, games: d.games };
        }
      }
      const mKeys = ['teach', 'ai', 'pvp', 'lan', 'other'];
      for (let m = 0; m < mKeys.length; m++) {
        const mk = mKeys[m];
        modeBreakdown[mk].games += d.modes[mk] || 0;
        modeBreakdown[mk].durationMs += d.modeDurationMs[mk] || 0;
      }
    }

    const todayBucket = allDaysMap[todayKey];
    const todayDurationMs = todayBucket ? todayBucket.durationMs : 0;
    const todayGames = todayBucket ? todayBucket.games : 0;
    const avgDailyMs = activeDays > 0 ? Math.round(totalDurationMs / activeDays) : 0;
    const avgGameMs = totalGames > 0 ? Math.round(totalDurationMs / totalGames) : 0;
    const activeDayList = days
      .filter((d) => d.games > 0 || d.durationMs > 0)
      .slice()
      .reverse();

    return {
      range,
      includeExternal,
      todayKey,
      summary: {
        totalDurationMs,
        todayDurationMs,
        todayGames,
        totalGames,
        completedGames,
        totalMoves,
        activeDays,
        avgDailyMs,
        avgGameMs,
        currentStreakDays,
        bestStreakDays,
        peakDay,
        totalAiCostUsd,
        totalAiTokens,
      },
      modeBreakdown,
      days,
      activeDayList,
    };
  }

  const ChessPGNLibrary = {
    CLASSIC_CATEGORIES,
    CLASSIC_GAMES,
    MAX_SINGLE_MOVE_GAP_MS,
    looksLikeFEN,
    validateCustomFEN,
    parsePGN,
    parseMultiPGN,
    buildMoveTextFromMoves,
    buildPGN,
    generateRandomGame,
    getClassicText,
    toLocalDateKey,
    addLocalDays,
    isSelfPlayedRecord,
    estimateRecordDuration,
    recordMatchesDateKey,
    analyzeDailyPlayStats,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessPGNLibrary;
  } else {
    global.ChessPGNLibrary = ChessPGNLibrary;
  }
})(typeof window !== 'undefined' ? window : globalThis);
