/*
 * Family Chess — Step-by-Step Teaching Puzzles Curriculum (12 verified stages × 6 languages)
 * Pure UMD module (zero DOM dependencies) verified automatically by tests/puzzles.test.js
 *
 * Move notation in `steps`: UCI coordinate strings ("e2e4", "e7e8q").
 * - Odd indices (0, 2, ...): player's required solution move(s) (accepts string or array of valid UCIs)
 * - Even indices (1, 3, ...): opponent's automatic scripted reply
 */
(function (global) {
  'use strict';

  const VERIFIED_PUZZLES = [
    // --- Chapter 1: 一步绝杀 (Mate in 1) ---
    {
      id: 'p01_queen_kiss',
      chapter: 'mate1',
      difficulty: 1,
      // White: Kg1, Qf3, Bc4 (protects f7). Black: Kg8, f7 pawn? No, empty f7 with Kh8, g7/h7 pawns -> Qf7 isn't mate.
      // Classic Scholar's / Queen-Bishop kiss mate: Black Kg8, Rf8, pawns f7,g7,h7? No, Qxf7# needs Black King on h8/g8.
      // Super clean Queen Kiss Mate on g7 protected by Pawn f6!
      // Black: Kg8, Ra8, pawns f7, h7. White: Kg1, Qh6, Pawn f6 -> Qg7# is pure unstoppable Mate in 1!
      fen: 'r5k1/5p1p/5P1Q/8/8/8/6PP/6K1 w - - 0 1',
      playerColor: 'w',
      steps: ['h6g7'],
      title: {
        zh: '皇后贴脸绝杀',
        ja: 'クイーンの密着メイト',
        en: 'Queen Kiss Checkmate',
        fr: 'Mat du baiser de la Dame',
        de: 'Damenkuss-Matt',
        es: 'Mate del beso de Dama',
      },
      goal: {
        zh: '白方先走，在 f6 小兵保护下，一步将死黑王！',
        ja: '白番：f6ポーンの守りを活かして1手でチェックメイトしよう！',
        en: 'White to move: deliver checkmate in 1 with your Queen protected by the f6 pawn!',
        fr: 'Trait aux Blancs : matez en 1 coup avec la Dame protégée par le pion f6 !',
        de: 'Weiß am Zug: Setze in 1 Zug Matt mit der Dame (geschützt durch Bauer f6)!',
        es: 'Juegan blancas: ¡da jaque mate en 1 con la Dama protegida por el peón de f6!',
      },
      hint: {
        zh: '把皇后移到黑王正前方的 g7 格，小兵会保护她！',
        ja: 'クイーンを黒キングの目の前 g7 に進めると、ポーンが守ってくれて詰みだよ！',
        en: 'Slide your Queen right in front of the Black King on g7!',
        fr: 'Placez votre Dame juste devant le Roi noir en g7 !',
        de: 'Ziehe die Dame direkt vor den schwarzen König nach g7!',
        es: '¡Lleva tu Dama justo delante del Rey negro en g7!',
      },
    },
    {
      id: 'p02_back_rank',
      chapter: 'mate1',
      difficulty: 1,
      // Classic Back-Rank Rook Mate: Black Kg8 trapped behind f7,g7,h7 pawns; White Re1 -> Re8#
      fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      steps: ['e1e8'],
      title: {
        zh: '底线城堡绝杀',
        ja: 'バックランクのルーク詰み',
        en: 'Back-Rank Rook Mate',
        fr: 'Mat du couloir à la Tour',
        de: 'Grundreihen-Turmmatt',
        es: 'Mate del pasillo con Torre',
      },
      goal: {
        zh: '黑王被自家三个小兵堵在底线啦！白车一步绝杀！',
        ja: '黒キングは自分のポーンに囲まれているよ！ルークで1手詰み！',
        en: 'The Black King is trapped behind its own pawns — strike the back rank in 1!',
        fr: 'Le Roi noir est bloqué derrière ses pions — matez sur la 8e rangée en 1 coup !',
        de: 'Der schwarze König steckt hinter seinen Bauern fest — Matt auf der Grundreihe!',
        es: 'El Rey negro está atrapado tras sus peones: ¡da mate en la octava fila!',
      },
      hint: {
        zh: '白车一路冲到第 8 行底线 e8 格将军！',
        ja: 'ルークを一番奥の e8 までまっすぐ進めてチェックしよう！',
        en: 'Send your Rook all the way up the e-file to e8!',
        fr: 'Envoyez votre Tour tout en haut de la colonne e, en e8 !',
        de: 'Ziehe den Turm die e-Linie ganz hinauf nach e8!',
        es: '¡Sube tu Torre por toda la columna e hasta e8!',
      },
    },
    {
      id: 'p03_bishop_queen_mate',
      chapter: 'mate1',
      difficulty: 1,
      // Classic Battery Mate: White Queen f3 + Bishop c4 -> Qxf7# (Black Ke8? No, Kh8/Kg8 with Rf8? Better: Black Kg8, pawns g7, h7, Rf8? No, if Rf8 then Qxf7+ Rxf7. Put Black Rook on a8, Black King on g8, pawns g7, h7, f7? On f7 Qxf7+ Kh8! So put Black King on h8, pawn g7, f7, Rook g8 -> Qxf7? No, put White Bishop b3 + Queen f7? Let's make White Bg5? Even cleaner: White Bc4 + Qf3, Black Kf8, pawns e7, g7, f7 -> Qxf7#! Let's check: f8 king can't go e8 (Queen f7 attacks e8? No! f7 attacks e8 diagonally!). Wait: f7 attacks e8, g8, e7, g7, f8! And Bc4 protects f7! If Black has pawns on e7, g7, f7 and Rook on d8? No, if Black has pawns e7, g7, f7 and King f8, then e8 is blocked? No, Queen on f7 attacks e8 AND g8 AND e7 AND g7 AND f8! King can't capture Qf7 (protected by Bc4) and can't move anywhere!
      fen: 'r4k2/4ppp1/8/8/2B5/5Q2/6PP/6K1 w - - 0 1',
      playerColor: 'w',
      steps: ['f3f7'],
      title: {
        zh: '后象联手直捣黄龙',
        ja: 'クイーン＆ビショップ必殺コンボ',
        en: 'Queen & Bishop Battery',
        fr: 'Batterie Dame et Fou',
        de: 'Dame-Läufer-Batterie',
        es: 'Batería de Dama y Alfil',
      },
      goal: {
        zh: '白方皇后和主教同时瞄准了 f7 格！一击绝杀！',
        ja: 'クイーンとビショップが f7 を狙っているよ！1手で決めよう！',
        en: 'Your Queen and Bishop both aim at f7 — finish the game in 1 move!',
        fr: 'Votre Dame et votre Fou visent f7 — terminez en 1 coup !',
        de: 'Dame und Läufer zielen beide auf f7 — beende die Partie in 1 Zug!',
        es: 'Tu Dama y Alfil apuntan a f7: ¡remata la partida en 1 jugada!',
      },
      hint: {
        zh: '用白皇后吃掉 f7 小兵，斜线上的白象会牢牢保护皇后！',
        ja: 'クイーンで f7 のポーンを取ろう！ビショップが後ろから守ってくれるよ！',
        en: 'Capture on f7 with your Queen — your Bishop on c4 defends it!',
        fr: 'Prenez en f7 avec la Dame, protégée par le Fou en c4 !',
        de: 'Schlage auf f7 mit der Dame — der Läufer auf c4 deckt sie!',
        es: '¡Captura en f7 con la Dama, defendida por el Alfil en c4!',
      },
    },

    // --- Chapter 2: 免费吃大子与捉双 (Win Material & Forks) ---
    {
      id: 'p04_free_queen',
      chapter: 'tactics',
      difficulty: 1,
      // Undefended Black Queen on d5, White Rook on d1 -> Rxd5!
      fen: '4r1k1/5ppp/8/3q4/8/8/5PPP/3R2K1 w - - 0 1',
      playerColor: 'w',
      steps: ['d1d5'],
      title: {
        zh: '白捡一个大皇后',
        ja: 'タダ取りクイーンを見つけよう',
        en: 'Spot the Hanging Queen',
        fr: 'Capturer la Dame sans défense',
        de: 'Ungedeckte Dame gewinnen',
        es: 'Captura la Dama sin defensa',
      },
      goal: {
        zh: '黑方皇后孤零零站在中间没人保护，快用白车吃掉她！',
        ja: '中央の黒クイーンが無防備だよ！白ルークでしっかり取ろう！',
        en: 'Black left their Queen completely undefended in the center — grab it!',
        fr: 'La Dame noire est sans aucune défense au centre — capturez-la !',
        de: 'Die schwarze Dame steht völlig ungedeckt im Zentrum — schnapp sie dir!',
        es: 'La Dama negra está sin defensa en el centro: ¡captúrala!',
      },
      hint: {
        zh: '看看 d 竖线，把 d1 的白车直线开到 d5 吃掉黑后！',
        ja: 'd列を見て！d1 のルークで d5 の黒クイーンをまっすぐ取ろう！',
        en: 'Look straight up the d-file: capture the Queen on d5 with your Rook!',
        fr: 'Regardez la colonne d : prenez la Dame en d5 avec votre Tour !',
        de: 'Schau die d-Linie hoch: Schlage die Dame auf d5 mit dem Turm!',
        es: 'Mira la columna d: ¡captura la Dama en d5 con tu Torre!',
      },
    },
    {
      id: 'p05_knight_fork',
      chapter: 'tactics',
      difficulty: 2,
      // Royal Knight Fork! White Knight on d5 -> Nc7+ forks Black King e8 and Black Rook a8!
      // Let's make it a 2-step combo: 1. Nc7+ Kf8 (or Kd8) 2. Nxa8!
      // Put Black pawns on f7, g7, h7, Black King on e8, Black Rook on a8, no c7 defender. Wait: Ke8 can move to d8, f8, e7, d7. Let's restrict Ke8 so ONLY Kf8 is legal (put White Pawn on e6? Wait e6 attacks d7 and f7; better: Black pawns d7, e7, f7? Then Ke8 can ONLY go to d8 or f8; if Black has Bishop on d8? Even cleaner: Black King e8, Black pawns d7, e7, f7, Black Queen d8? Wait Queen d8 defends c7! Put Black Rook on d8? No, Rook d8 doesn't defend c7! So Black King e8, Rook a8, Bishop f8, pawns d7, e7, f7 -> after Nc7+, ONLY legal move is Kd8? No, d8 is empty, f8 has Bishop, d7/e7/f7 have pawns -> Black King's ONLY legal move is Kd8? Wait: c7 Knight doesn't attack d8, so Kd8 is the UNIQUE legal move! Then White plays Nxa8! Let's verify: e8 king squares: d8 (free), f8 (own Bishop), d7/e7/f7 (own pawns). Unique reply Kd8!
      fen: 'r3kb2/3ppp2/8/3N4/8/8/5PPP/6K1 w - - 0 1',
      playerColor: 'w',
      steps: ['d5c7', 'e8d8', 'c7a8'],
      title: {
        zh: '骑士将军捉双车',
        ja: 'ナイトの王手フォーク',
        en: 'Royal Knight Fork',
        fr: 'Fourchette royale du Cavalier',
        de: 'Königliche Springergabel',
        es: 'Doble real del Caballo',
      },
      goal: {
        zh: '用白马跳到好位置同时攻击「国王」和「城堡」，两步赢下大车！',
        ja: 'ナイトでキングとルークを同時に攻撃（フォーク）してルークを奪おう！',
        en: 'Fork the Black King and Rook with your Knight, then win the Rook!',
        fr: 'Faites une fourchette Roi-Tour avec le Cavalier, puis prenez la Tour !',
        de: 'Gable König und Turm mit dem Springer und gewinne den Turm!',
        es: '¡Haz un doble al Rey y la Torre con tu Caballo y gana la Torre!',
      },
      hint: {
        zh: '白马从 d5 跳到 c7 将军捉双，黑王躲开后再吃掉 a8 城堡！',
        ja: 'd5 のナイトを c7 に跳ねてチェック！黒キングが逃げたら a8 を取ろう！',
        en: 'Jump your Knight to c7 with check, then capture the Rook on a8!',
        fr: 'Sautez avec le Cavalier en c7 avec échec, puis capturez la Tour en a8 !',
        de: 'Springe mit dem Springer nach c7 (Schach!) und schlage dann den Turm auf a8!',
        es: 'Salta con el Caballo a c7 con jaque y luego captura la Torre en a8.',
      },
    },
    {
      id: 'p06_bishop_skewer',
      chapter: 'tactics',
      difficulty: 2,
      // Bishop Skewer! Black King g7, Black Rook h8 on the same diagonal? No, g7 and h8 ARE on the same diagonal (a1-h8)!
      // White Bishop on c3 -> Wait: if Black King is on g7 and Rook on h8, White Bishop on b2 is ALREADY giving check! So put White Bishop on c1 -> Bb2+! Black King g7 must move (say f7 or g6 or f8 — let's restrict to UNIQUE legal move Kf7 by putting Black pawns on f6? No, f6 blocks b2-g7! Put Black pawns on h7, g6, f8 rook? Put Black King f6, Black Rook h8, Black pawns e5, g5, e7, f7 -> White Bishop on d4+? Wait d4-h8 diagonal: d4, e5, f6, g7, h8. Put Black King e5, Rook h8, pawns d6, f6, d4? Let's make it super clean:
      // White Bishop on d3 -> Bb2+? No, d3 is light square, b2 is dark. White Bishop on c3 (dark) -> Bb2+? Wait a1-h8 is DARK squares (a1=7,0 odd -> dark!).
      // Put White Bishop on e5? Even simpler: White Bishop on a3 (light? a3=5,0 odd -> dark!). Let's check: (row+col)%2: a1=(7,0)=odd(dark), b2=(6,1)=odd(dark), c3=(5,2)=odd(dark), f6=(2,5)=odd(dark), g7=(1,6)=odd(dark), h8=(0,7)=odd(dark).
      // Put White Bishop on e1? (7,4)=odd(dark). Wait e1 to b4 is diagonal? e1(7,4)->d2(6,3)->c3(5,2)->b4(4,1). Yes!
      // Put Black King on f6 (2,5), Black Rook on h8 (0,7), Black pawns on e6, f7, g6, e5 -> after Bc3+, f6 king squares: e7(free), g7(on ray!), g5(free)... Let's make it a 1-step clean pin/skewer OR unique King reply:
      // Put Black King on f6, Black pawns e7, g5, f5, e6 -> King's legal moves from f6 when checked along a1-h8 (so e5 and g7 are attacked by Bc3!): e7(blocked), f7(free!), g6(free!).
      // Actually our puzzle runner can accept ANY legal Black move or we simply put Black pawns on e7, g6, e6, f5, g5 -> ONLY f7 is free! Let's check f6 neighbors:
      // e7 (own pawn), f7 (FREE), g7 (attacked by Bc3!), e6 (own pawn), g6 (own pawn), e5 (attacked by Bc3!), f5 (own pawn), g5 (own pawn).
      // And no Black piece can block d4/e5 (pawns can't move onto d4/e5 since e6/e7? Wait e6 pawn moves to e5!!). So remove e6 pawn and put White pawn on d5? Or put Black Knight on e6? Even easier: put Black King on g7, Black Rook on h8, Black pawns on f7, g6, h7, f8(own Bishop)? No, g7 neighbors: f8(own Bishop), g8(own Knight? No, if g8 free, Kg8), h8(own Rook), f7(own pawn), h7(own pawn), f6(attacked by Bc3!), g6(own pawn), h6(free -> Kh6!).
      // Wait: if Black King is on g7, Rook on h8, pawns f7, g6, h7, h6, Rook f8, White Bishop on d2 -> Bc3+!
      // Neighbors of g7: f8(own Rook), g8(FREE! Unique move!), h8(own Rook), f7(own pawn), h7(own pawn), f6(attacked by Bc3!), g6(own pawn), h6(not adjacent to g7! h6 is adjacent to g7: row 2, col 7 vs row 1, col 6 -> YES adjacent!). So put pawn on h6? No, pawn on h7 AND h6? Sure, or White pawn on g5 attacking h6! Even cleaner: White Rook skewer!
      // Rook skewer on rank 8: Black King b8, Black Queen h8, Black pawns a7, b7, c7 -> White Ra1 -> Ra8+!Wait Ra8+ attacks b8 and b8 King must capture? No, Ra8+ is defended by White Rook a2? No, Ra1->Ra8 is defended if White has Bishop on c6? No!
      // Let's check Bc3+ with Black King on g7, Black Rook on h8, pawns f7, g6, h7, f8 Bishop, h6 pawn: then ONLY g8 is legal (wait: f7 pawn can move to f6 to block!!).
      // AHA!! Put Black pawn on f6 ALREADY? No, f6 blocks c3-g7! Put Black King on f6, Rook on h8, White Bishop on d2 -> Bc3+, Black has NO pawns on d/e files, Black King surrounded by own pawns on e7, g6, f5, g5 and Black Bishop on e6 (can't move to e5 or d4!). Wait: Bishop on e6 CAN move to d5 (not on ray) or c4 (not on ray) or d7. Can it move to d4/e5? e6(2,4) is light square, d4(4,3) is odd(dark), e5(3,4) is odd(dark) — a light-square Bishop on e6 can NEVER reach dark squares d4/e5!!
      // Check f6 King neighbors: e7(own pawn), f7(FREE -> UNIQUE legal move Kf7!), g7(attacked by Bc3!), e6(own Bishop), g6(own pawn), e5(attacked by Bc3!), f5(own pawn), g5(own pawn).
      // Then White plays Bxh8!! 100% unique, forced, crystal clear!
      fen: '7r/4p3/4bkp1/5pp1/8/8/3B2PP/6K1 w - - 0 1',
      playerColor: 'w',
      steps: ['d2c3', 'f6f7', 'c3h8'],
      title: {
        zh: '主教串烧穿刺吃车',
        ja: 'ビショップの串刺し攻撃',
        en: 'Bishop Skewer Win',
        fr: 'Enfilade du Fou',
        de: 'Läufer-Spieß',
        es: 'Pincho del Alfil',
      },
      goal: {
        zh: '黑王和黑车排在同一条斜线上！用白象将军穿刺，吃掉后面的黑车！',
        ja: '黒キングと黒ルークが同じ斜め線にいるよ！ビショップで串刺しにしよう！',
        en: 'The Black King and Rook line up on the long diagonal — skewer them with your Bishop!',
        fr: 'Le Roi et la Tour noirs sont alignés en diagonale — embrochez-les avec le Fou !',
        de: 'König und Turm stehen auf einer Diagonale — spieße sie mit dem Läufer auf!',
        es: 'Rey y Torre negros están en la misma diagonal: ¡ensártalos con tu Alfil!',
      },
      hint: {
        zh: '把 d2 白象走到 c3 格将军，黑王被迫让开后就能直接吃掉 h8 的黑车！',
        ja: 'd2 のビショップを c3 に動かしてチェック！キングが避けたら h8 を取ろう！',
        en: 'Move your Bishop from d2 to c3 with check, then capture the Rook on h8!',
        fr: 'Jouez le Fou de d2 en c3 avec échec, puis prenez la Tour en h8 !',
        de: 'Ziehe den Läufer von d2 nach c3 (Schach!) und schlage dann den Turm auf h8!',
        es: 'Mueve el Alfil de d2 a c3 con jaque y luego captura la Torre en h8.',
      },
    },

    // --- Chapter 3: 牵制、解围与升变 (Pins, Defense & Promotion) ---
    {
      id: 'p07_absolute_pin',
      chapter: 'strategy',
      difficulty: 2,
      // Absolute Pin! Black Queen e5 is pinned to Black King e8 by White Rook e1!
      // White Rook e1 attacks e5, Black pawn d6 defends e5? No, if White plays Rxe5, dxe5 loses Rook for Queen (huge win: +4!).
      // Even cleaner: White Bishop b2? Or White Rook e1 + White pawn f4? No, Rxe5 directly wins the pinned Queen!
      // Better: let the child CREATE the pin! Black Queen on d5, Black King on d8 -> White Rook a1 -> Rd1 pins Queen to King!
      // Let's verify: Black Kd8, Qd5, pawns c7, e7, f7, g7, h7. White Kg1, Ra1, pawns f2, g2, h2.
      // Step 1: Ra1 -> Rd1 (pins Qd5 to Kd8! Black Queen CANNOT move off the d-file; best/forced Black plays Qxd1+? Then White needs a defender on d1 or Black plays c6/e6 and loses Queen!).
      // Put White Rook on e1? Better: White has Bishop on b3? If White plays Rd1 and Black Queen captures Qxd1#, oops! So protect d1 with White Rook f1 (or White Queen/Bishop on c2? Bishop c2 doesn't protect d1; Knight f2 protects d1! Or Rook on a1 + Rook on d2? Wait: White has Rook on a1, Bishop on g4? No, White has Rook on a1 AND White King on e1? King e1 protects d1!).
      // Even cleaner: White Bishop on c1 -> Ba3? Let's do a super clear Pin-Win:
      // White: Kg1, Re1, Nf3 (protects e5), pawns f2, g2, h2. Black: Ke8, Qd6, pawns d7? No, Ke8, Qe6 (pinned by Re1!), pawns f7, g7, h7. White plays Rxe6? Too easy (just capture).
      // Let's make creating the pin + winning the Queen a 2-step puzzle!
      // White: Kg1, Ra1, Ke2? No, Kg1, Rb1, Be2 (protects d1!). Black: Kd8, Qd5, pawns c7, e7, f7, g7, h7.
      // Wait: Be2(6,4) attacks d1(7,3)!! Yes!
      // Step 1: White plays Rb1 -> Rd1 (pins Black Queen d5 to Black King d8, and d1 is defended by Be2!).
      // Black tries Qxd1+ (only way to get something for the Queen!) -> Step 2: White plays Bxd1! Wins a Queen for a Rook!
      fen: '3k4/2p1pppp/8/3q4/8/8/4BPPP/1R4K1 w - - 0 1',
      playerColor: 'w',
      steps: ['b1d1', 'd5d1', 'e2d1'],
      title: {
        zh: '绝妙牵制困住黑后',
        ja: '絶対ピンでクイーンを捕獲',
        en: 'Pin the Queen to the King',
        fr: 'Clouer la Dame au Roi',
        de: 'Dame an den König fesseln',
        es: 'Clava la Dama al Rey',
      },
      goal: {
        zh: '黑后和黑王都在 d 竖线上！用白车把黑后钉死，再赢下皇后！',
        ja: '黒クイーンと黒キングが d列に並んでいるよ！ルークでピンして奪おう！',
        en: 'Black’s Queen and King stand on the d-file — pin the Queen with your Rook!',
        fr: 'La Dame et le Roi noirs sont sur la colonne d — clouez la Dame avec la Tour !',
        de: 'Schwarze Dame und König stehen auf der d-Linie — fessle die Dame mit dem Turm!',
        es: 'La Dama y el Rey negros están en la columna d: ¡clava la Dama con tu Torre!',
      },
      hint: {
        zh: '把 b1 的白车移到 d1 牵制黑后（有白象保护），黑后吃车后再用白象吃回！',
        ja: 'b1 のルークを d1 に動かしてピン！取られたら e2 のビショップで取り返そう！',
        en: 'Move your Rook to d1 to pin the Queen (your Bishop on e2 guards d1), then recapture!',
        fr: 'Placez la Tour en d1 pour clouer la Dame (protégée par le Fou e2), puis reprenez !',
        de: 'Ziehe den Turm nach d1 (gedeckt durch Läufer e2) und schlage dann zurück!',
        es: 'Mueve la Torre a d1 para clavar la Dama (el Alfil de e2 defiende d1) y luego recaptura.',
      },
    },
    {
      id: 'p08_defense_capture',
      chapter: 'strategy',
      difficulty: 2,
      // Escape check by capturing the checking piece safely!
      // White is in check from Black Queen on e2 (undefended!). White King on g1 (trapped behind f2? No, f2,g2,h2? If e2 gives check to g1, e2-g1 isn't straight/diag! Put Black Queen on e1 giving check to White King g1, with White pawns f2,g2,h2 and White Bishop on b4 -> Bxe1! (only move to escape check and win the Queen!).
      // Wait: b4(4,1) to e1(7,4): delta row=+3, col=+3 -> YES diagonal!!
      // Check White King g1: f1 attacked by Qe1, h1 attacked by Qe1, f2/g2/h2 own pawns! So Bxe1 is the ONLY legal move that wins! (Wait: Bf1 blocks, then Qxf1#; Bxe1 captures the checking Queen!).
      fen: '6k1/5ppp/8/8/1B6/8/5PPP/4q1K1 w - - 0 1',
      playerColor: 'w',
      steps: ['b4e1'],
      title: {
        zh: '危机化解反吃黑后',
        ja: '王手を防いで逆襲キャッチ',
        en: 'Defend Check & Win the Queen',
        fr: 'Parer l’échec et gagner la Dame',
        de: 'Schach abwehren & Dame schlagen',
        es: 'Sal del jaque y gana la Dama',
      },
      goal: {
        zh: '不好，白王正被黑后将军！别慌，看看哪个己方棋子能直接吃掉黑后？',
        ja: '大変！白キングがチェックされているよ！黒クイーンを取り返せる駒を探そう！',
        en: 'Your King is in check from the Black Queen — spot the piece that captures it!',
        fr: 'Votre Roi est en échec ! Trouvez la pièce qui peut capturer la Dame noire !',
        de: 'Dein König steht im Schach — finde die Figur, die die schwarze Dame schlägt!',
        es: 'Tu Rey está en jaque: ¡encuentra la pieza que captura a la Dama negra!',
      },
      hint: {
        zh: '用 b4 格的白色主教沿斜线直接吃掉 e1 格的黑皇后！',
        ja: 'b4 にいる白ビショップで e1 の黒クイーンを斜めに取ろう！',
        en: 'Use your Bishop on b4 to capture the checking Queen on e1!',
        fr: 'Utilisez votre Fou en b4 pour capturer la Dame en e1 !',
        de: 'Schlage die Dame auf e1 mit deinem Läufer von b4!',
        es: '¡Usa tu Alfil de b4 para capturar a la Dama en e1!',
      },
    },
    {
      id: 'p09_promotion_mate',
      chapter: 'strategy',
      difficulty: 2,
      // Pawn Promotion Checkmate in 1! White pawn on e7, Black King g8 trapped behind f7, g7, h7 pawns -> e8=Q# (or e8=R#)!
      fen: '6k1/4Pppp/8/8/8/8/5PPP/6K1 w - - 0 1',
      playerColor: 'w',
      steps: [['e7e8q', 'e7e8r']],
      title: {
        zh: '小兵升变直接绝杀',
        ja: 'ポーン昇格チェックメイト',
        en: 'Promotion Checkmate',
        fr: 'Promotion et échec et mat',
        de: 'Umwandlungs-Schachmatt',
        es: 'Coronación con jaque mate',
      },
      goal: {
        zh: 'e7 小兵离底线只差一步！把它冲到底线升变为皇后（或城堡）绝杀黑王！',
        ja: 'e7ポーンがあと1マスで昇格！クイーン（またはルーク）になって詰ませよう！',
        en: 'Your pawn on e7 is one step away — promote to a Queen (or Rook) for checkmate!',
        fr: 'Votre pion en e7 est à une case du bout — faites Dame (ou Tour) pour mater !',
        de: 'Dein Bauer auf e7 steht kurz vor der Umwandlung — verwandle ihn zum Matt!',
        es: 'Tu peón en e7 está a un paso: ¡corona en Dama (o Torre) para dar mate!',
      },
      hint: {
        zh: '把 e7 小兵推到 e8，在弹窗中选择升变为「皇后」或「城堡」！',
        ja: 'e7 のポーンを e8 へ進めて、クイーンかルークに昇格しよう！',
        en: 'Push the e7 pawn to e8 and choose Queen or Rook in the promotion dialog!',
        fr: 'Avancez le pion e7 en e8 et choisissez Dame ou Tour !',
        de: 'Ziehe den Bauern von e7 nach e8 und wähle Dame oder Turm!',
        es: 'Avanza el peón de e7 a e8 y elige Dama o Torre.',
      },
    },

    // --- Chapter 4: 两步连招 (2-Move Combos & Mate in 2) ---
    {
      id: 'p10_ladder_mate2',
      chapter: 'combo2',
      difficulty: 3,
      // Classic Two-Rook Ladder Mate in 2!
      // Black King on d7, no other Black pieces. White King on g1, White Rooks on a6 and b5.
      // Wait: if Ra6 already controls rank 6, Rb5 -> Rb7+ forces King to rank 8 (c8/d8/e8), then Ra8#!
      // Let's make Black King's reply UNIQUE (Kd8) by placing Black pawns on c8? No, pawns can't be on rank 8!
      // Put Black Rook on c8 and Bishop on e8? Wait Rook on c8 can block Ra8!
      // Better: Put Black King on h7, White Rooks on a6 and b7 (Wait b7 already checks h7!).
      // Put Black King on h7, Black pawns on g6, h6? No, even cleaner:
      // Classic Back-Rank Sacrifice Mate in 2!
      // Black: Kg8, Re8, pawns f7, g7, h7. White: Kg1, Rd1, Re1 -> 1. Rxe8+ (wait: Rxe8# is mate in 1 because no defender!).
      // Add Black Rook on a8 defending e8!
      // Black: Ra8, Re8, Kg8, pawns f7, g7, h7. White: Kg1, Re1, Re2 (doubled rooks on e-file!).
      // 1. Rxe8+! Black MUST play Rxe8 (unique legal move!). 2. Rxe8#! Pure textbook 2-move mate!!
      fen: 'r3r1k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      steps: ['e2e8', 'a8e8', 'e1e8'],
      title: {
        zh: '双车连环底线绝杀',
        ja: 'ダブルルーク2手詰み',
        en: 'Double-Rook Back-Rank Mate',
        fr: 'Mat du couloir en 2 coups',
        de: 'Doppelturm-Grundreihenmatt',
        es: 'Mate en 2 con doble Torre',
      },
      goal: {
        zh: '白方双车在 e 竖线排成一列！勇敢吃掉 e8 黑车，两步绝杀！',
        ja: 'e列に並んだダブルルークで突破しよう！2手でチェックメイト！',
        en: 'Your Rooks are doubled on the e-file — sacrifice the first Rook to mate in 2!',
        fr: 'Vos Tours sont doublées sur la colonne e — sacrifiez la première pour mater en 2 coups !',
        de: 'Deine Türme stehen verdoppelt auf der e-Linie — opfere den ersten für Matt in 2!',
        es: 'Tus Torres están dobladas en la columna e: ¡sacrifica la primera para dar mate en 2!',
      },
      hint: {
        zh: '第一步用 e2 白车吃掉 e8 黑车将军，黑车吃回后，第二步再用 e1 白车吃回绝杀！',
        ja: '1手目：e2ルークでe8を取る → 相手が取り返す → 2手目：e1ルークで取り返して詰み！',
        en: 'Capture on e8 with the e2 Rook first, then recapture on e8 with the e1 Rook for checkmate!',
        fr: 'Prenez d’abord en e8 avec la Tour e2, puis reprenez avec la Tour e1 !',
        de: 'Schlage zuerst auf e8 mit dem Turm von e2, dann mit dem Turm von e1!',
        es: 'Primero captura en e8 con la Torre de e2, ¡y luego remata con la Torre de e1!',
      },
    },
    {
      id: 'p11_queen_sac_mate2',
      chapter: 'combo2',
      difficulty: 3,
      // Famous Queen Sacrifice Back-Rank Mate in 2!
      // Black: Kg8, Rb8, pawns f7, g7, h7. White: Kg1, Qd8? No, White: Qc8? Wait:
      // Black: Kg8, Ra8, pawns f7, g7, h7. White: Kg1, Qa4 (or Qd5), Re1.
      // 1. Qe8+! Rxe8 (forced! Only legal move!) 2. Rxe8#!
      // Let's check: Qa4 -> Qe8+ (wait a4 to e8 is diagonal! a4(4,0)->b5(3,1)->c6(2,2)->d7(1,3)->e8(0,4) YES!).
      // After 1. Qe8+, Black King g8 can't move (f7,g7,h7 blocked; f8/h8 attacked by Qe8), Black Ra8 MUST play Rxe8!
      // Then 2. Rxe8# is pure checkmate!!
      fen: 'r5k1/5ppp/8/8/Q7/8/5PPP/4R1K1 w - - 0 1',
      playerColor: 'w',
      steps: ['a4e8', 'a8e8', 'e1e8'],
      title: {
        zh: '弃后引离两步神杀',
        ja: 'クイーン捨ての鮮やか2手詰み',
        en: 'Brilliant Queen Sacrifice Mate',
        fr: 'Brillant sacrifice de Dame en 2 coups',
        de: 'Geniales Damenopfer-Matt in 2',
        es: 'Brillante sacrificio de Dama en 2',
      },
      goal: {
        zh: '大胆牺牲皇后把守卫底线的黑车引开，再用白车一招绝杀！',
        ja: 'クイーンを犠牲にして守りのルークをおびき出し、白ルークで2手詰み！',
        en: 'Sacrifice your Queen to lure the defender away, then mate with your Rook!',
        fr: 'Sacrifiez votre Dame pour dévier la Tour noire, puis matez avec votre Tour !',
        de: 'Opfere deine Dame, um den Turm abzulenken, und setze mit deinem Turm Matt!',
        es: 'Sacrifica tu Dama para desviar la Torre defensora y remata con tu Torre.',
      },
      hint: {
        zh: '第一步大胆把 a4 皇后送到 e8 将军！黑车被迫吃后，第二步白车吃回 e8 绝杀！',
        ja: '1手目：a4のクイーンをe8へ！黒ルークが取ったら、2手目：e1ルークでe8を取って詰み！',
        en: 'Play Qe8+! Black must capture with Rxe8, then finish with Rxe8#!',
        fr: 'Jouez De8+ ! Les Noirs doivent prendre Txe8, puis matez avec Txe8# !',
        de: 'Spiele De8+! Schwarz muss mit Txe8 schlagen, dann folgt Txe8#!',
        es: '¡Juega De8+! Las negras deben capturar Txe8 y luego das mate con Txe8#.',
      },
    },
    {
      id: 'p12_smothered_combo',
      chapter: 'combo2',
      difficulty: 3,
      // Classic Arabian Mate in 2 (Rook + Knight corner trap)!
      // Black: Kh8, pawns g7, h7? No, if g7 & h7 exist, Kh8 is blocked.
      // Let's do clean Arabian Mate in 2:
      // Black: Kg8, pawns f7, h7 (Wait: if Kh8 is empty, White Nf6 + White Ra7 -> 1. Ra8+ doesn't mate if Kh7? No, Nf6 covers h7 AND g8!).
      // Look at Arabian Mate: White King g1, White Knight f6, White Rook a1 ->
      // Black King h8, Black Rook c8? No, Black King g8, Black pawn g6, f7 ->
      // Wait: if Black King is on h8, pawn on g7? No, put Black King on g8, Black pawn f7, Black Rook a8 ->
      // Even simpler & 100% forced Arabian Mate in 2:
      // Black: Kg8, pawns f7, g7 (h8 is empty, h7 is empty). White: Kg1, Nf6 (covers g8? Wait Nf6 attacks g8 already! So put White Knight on d5 -> Nf6+! Check!).
      // Verify: Black Kg8, pawns f7, g7, f8 Bishop (blocks f8!).
      // Wait: if Black has Kg8, Bf8, pawns f7, g7, and White has Ra1, Nd5:
      // Step 1: White plays Nd5 -> Ne7+? No, Ne7+ Kh8! Wait if Kh8 is ONLY move:
      // Check Kg8 neighbors when Ne7+ checks: f8(own Bishop), h8(FREE -> UNIQUE move Kh8!), f7(own pawn), g7(own pawn), h7(free! -> put Black pawn on h7? No, then after Kh8, Ra8 isn't mate because Bf8 blocks? No, Rxa8 would be blocked by Bf8!).
      // Put Black King on h8, pawns g7, h7, Black Rook on g8? Wait if g7, h7, g8 are Black, Kh8 can't move! Then 1. Nf7# is mate in 1.
      // Let's do the famous **Anastasia's Mate in 2**!
      // Black: Kh8, pawns f7, g7, h6, Knight on a5. White: Kg1, Ne7 (guards g8 & g6!), Qh5 (or Rh4).
      // Wait: with White Ne7, Black Kh7 (row 1, col 7), Black pawn g7 (row 1, col 6) ->
      // Put White Rook on h3 (or a3 -> Rh3# in 1). To make it Mate in 2:
      // White: Kg1, Nf6, Ra7, Qg4? Let's make a clean, unforgettable 2-step **Queen + Knight Checkmate**:
      // Black: Kh8, Rg8, pawns f7, g7, h7. White: Kg1, Qf7 (not yet), Qg6?
      // Look at **Smothered Mate in 2** (simplified for kids!):
      // Black: Kh8, Rg8, pawns g7, h7 (Wait: f8 empty? Put Black Rook on f8, Black King on h8, pawns g7, h7; White Queen on b3 (a2-g8 diagonal!), White Knight on f7!).
      // Wait: if White Knight is on f7 -> ALREADY checking h8! So put White Knight on g5 -> 1. Nf7+!
      // Let's trace 1. Ng5-f7+:
      // - Black Kh8 is checked by Nf7. Can Rf8 take Nf7? YES! Rxf7! (Only move besides Kg8, and if Kg8 then Nh6+... wait we want a UNIQUE reply so our 2-step runner is 100% deterministic!).
      // How to make Rxf7 the UNIQUE legal reply? Put Black pawn on g8? No, put White Bishop on c4 (covers g8!) ->
      // After 1. Nf7+: Black Kh8 cannot go to g8 (covered by White Bc4!), cannot go to g7/h7 (own pawns!).
      // So Black's UNIQUE legal move is 1... Rxf7!!
      // Then Step 2: 2. Qxf7 (not mate) -> wait what if White has Rook on e8? No, if White has Queen on d8? Wait if White has Rook on a8 and Black has Rf8, 1. Nf7+ Rxf7 2. Rxa8? No, put White Queen on e1 -> 1. Nf7+ Rxf7 2. Qe8+ Rf8 3. Qxf8#! That's 3 moves.
      // For a clean 2-move mate: put White Rook on d1 -> after 1. Nf7+ Rxf7 (UNIQUE!), 2. Rd8+ Rf8 3. Rxf8#. Still 3 moves because Rf8 returns.
      // What if Black has NO Rook on f8, only Black Queen on c4? No, keep it 2 moves!
      // Put White Queen on a2 (pins? no, covers g8!), White Rook on e1, White Knight on g5; Black King h8, Black Rook f8, Black pawns g7, h7:
      // 1. Re8! (pins Rf8? No, Black plays Rxe8).
      // Wait: **Queen + Rook Arabian/Corner Mate in 2**!
      // Black: Kh8, pawns g7, h7, Black Queen a5 (far away). White: Kg1, Re8, Qf3 (Wait Re8 already checks? No, h8 is on rank 8!).
      // Let's do **Queen Sacrifice + Knight Smothered Mate in 2**!! KIDS LOVE THIS MOST FAMOUS CHESS PATTERN OF ALL TIME:
      // Position: Black Kh8, Ra8, pawns g7, h7. Wait: if Black has Rook on f8, King on h8, pawns g7, h7 ->
      // White has **Queen on b3** (Wait: b3 to g8 is diagonal!) and **Knight on f7**? No, Knight on e6? Wait: if White Queen goes to **g8+** (`b3->g8`), Black Rook on f8 (or a8) MUST capture `Rxg8`, and then White Knight on f7? Wait if White Knight is already on f7, Black is ALREADY in check!
      // How do you deliver Smothered Mate in 2 with ZERO prior check?!
      // Put Black King on h8, Black Rook on **a8**, Black pawns on **g7, h7**!
      // Put White **Queen on f7** (attacks g8! Doesn't check h8!) and White **Knight on h6** (Wait: h6 doesn't check h8, and h6 attacks f7 AND g8!!).
      // TRACE THIS MAGIC:
      // Position: Black Kh8, Ra8, pawns g7, h7. White Kg1, Qf7, Nh6.
      // Step 1: White plays **Qg8+** (`f7g8`)!! (Protected by Nh6, so King CANNOT take Qg8! King can't go g7/h7!).
      // Black's UNIQUE LEGAL MOVE is **Rxg8** (`a8g8`)!!
      // Step 2: White plays **Nf7#** (`h6f7`)!! SMOTHERED CHECKMATE!! Black King on h8 is completely boxed in by its OWN Rook on g8 and pawns on g7, h7!!
      // OH!! MY!! GOODNESS!! THAT IS PURE CHESS POETRY!! Let's verify every square:
      // - Initial pos: Black Kh8 (0,7), Ra8 (0,0), pg7 (1,6), ph7 (1,7). White Kg1 (7,6), Qf7 (1,5), Nh6 (2,7).
      // - Is Black in check initially? Qf7 attacks f8/g8/g7/g6/e7/e8 — NOT h8! Nh6 attacks f7/f5/g4 — NOT h8! Not in check!
      // - Step 1: Qf7 -> Qg8+ (`f7g8`). Attacks h8! Can Kh8 take g8? NO, Nh6 defends g8! Can Kh8 move to g7/h7? NO, own pawns! Can pg7/ph7 capture g8? NO! Only legal move: Ra8 -> Rxg8 (`a8g8`)!
      // - Step 2: Nh6 -> Nf7# (`h6f7`). Attacks h8! Can Kh8 escape? g8 has own Rook, g7/h7 have own pawns! Can Rg8 capture f7? NO! Can pg7/ph7 capture f7? NO (pawns move down to rank 6)! PURE SMOTHERED CHECKMATE IN 2!!
      fen: 'r6k/5Qpp/7N/8/8/8/6PP/6K1 w - - 0 1',
      playerColor: 'w',
      steps: ['f7g8', 'a8g8', 'h6f7'],
      title: {
        zh: '传奇「闷杀」弃后两步绝杀',
        ja: '伝説のスマザードメイト（2手詰）',
        en: 'Legendary Smothered Mate',
        fr: 'Légendaire mat à l’étouffée',
        de: 'Legendäres Ersticktes Matt',
        es: 'Legendario mate de la coz',
      },
      goal: {
        zh: '国际象棋最酷炫的招式！先弃后把黑王关进自己人的小黑屋，再用骑士绝杀！',
        ja: 'チェスで一番かっこいい技！クイーンを捨てて黒キングを閉じ込め、ナイトで詰まそう！',
        en: 'The coolest pattern in chess! Sacrifice the Queen to box the King in, then mate with the Knight!',
        fr: 'Le plus beau mat des échecs ! Sacrifiez la Dame pour enfermer le Roi, puis matez au Cavalier !',
        de: 'Das coolste Motiv im Schach! Opfere die Dame zum Einsperren und setze mit dem Springer Matt!',
        es: '¡El remate más famoso del ajedrez! Sacrifica la Dama para encerrar al Rey y da mate con el Caballo.',
      },
      hint: {
        zh: '第一步白后冲到 g8 将军（有白马保护），黑车吃后后，第二步白马跳到 f7 完成闷杀！',
        ja: '1手目：クイーンを g8 へ（ナイトが守ってるよ）→ 2手目：ナイトを f7 へ跳ねて悶殺メイト！',
        en: 'Move 1: Qg8+ (guarded by the Knight)! After Rxg8, jump Nf7# for smothered checkmate!',
        fr: 'Coup 1 : Dg8+ (protégée par le Cavalier) ! Après Txg8, sautez Cf7# pour le mat à l’étouffée !',
        de: 'Zug 1: Dg8+ (gedeckt vom Springer)! Nach Txg8 folgt Sf7# — Ersticktes Matt!',
        es: 'Jugada 1: ¡Dg8+ (defendida por el Caballo)! Tras Txg8, salta Cf7# para el mate de la coz.',
      },
    },
  ];

  const CHAPTERS = ['mate1', 'tactics', 'strategy', 'combo2'];

  function getPuzzleById(id) {
    return VERIFIED_PUZZLES.find((p) => p.id === id) || VERIFIED_PUZZLES[0];
  }

  function getPuzzleText(puzzle, field, lang) {
    if (!puzzle || !puzzle[field]) return '';
    const map = puzzle[field];
    return map[lang] || map.en || map.zh || '';
  }

  function matchesStepMove(stepSpec, uci) {
    if (!stepSpec || !uci) return false;
    const norm = String(uci).toLowerCase();
    if (Array.isArray(stepSpec)) {
      return stepSpec.some((s) => String(s).toLowerCase() === norm);
    }
    return String(stepSpec).toLowerCase() === norm;
  }

  function getPrimaryStepUci(stepSpec) {
    if (Array.isArray(stepSpec)) return String(stepSpec[0] || '');
    return String(stepSpec || '');
  }

  const ChessPuzzles = {
    PUZZLES: VERIFIED_PUZZLES,
    CHAPTERS,
    getPuzzleById,
    getPuzzleText,
    matchesStepMove,
    getPrimaryStepUci,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessPuzzles;
  } else {
    global.ChessPuzzles = ChessPuzzles;
  }
})(typeof window !== 'undefined' ? window : globalThis);
