(function (global) {
  'use strict';

  const PIECE_INFO = {
    k: {
      zh: '王',
      fullZh: '国王',
      value: '无价',
      tip: '每次向任意方向走 1 格，不能走进被攻击的格子。可与车进行「王车易位」。',
    },
    q: {
      zh: '后',
      fullZh: '皇后',
      value: '9 分',
      tip: '棋盘上威力最大的棋子！可以横、竖、斜任意方向走任意格（不能越子）。',
    },
    r: {
      zh: '车',
      fullZh: '城堡',
      value: '5 分',
      tip: '可以横着或竖着走任意格（不能越子），并能配合国王进行「王车易位」。',
    },
    b: {
      zh: '象',
      fullZh: '主教',
      value: '3 分',
      tip: '只能沿着斜线走任意格（不能越子），白格象永远在白格，黑格象永远在黑格。',
    },
    n: {
      zh: '马',
      fullZh: '骑士',
      value: '3 分',
      tip: '走「日」字（两格直走加一格转弯），是唯一可以跳过其他棋子的棋子！',
    },
    p: {
      zh: '兵',
      fullZh: '小兵',
      value: '1 分',
      tip: '向前直走 1 格（第一步可走 2 格），斜前方吃子。走到对方底线可升变为后、车、象或马！',
    },
  };

  function buildPieceSVG(color, type) {
    const isWhite = color === 'w';
    const fill = isWhite ? 'url(#piece-w-fill)' : 'url(#piece-b-fill)';
    const stroke = isWhite ? '#2c221e' : '#14100e';
    const detail = isWhite ? '#2c221e' : '#efe6d8';
    const cls = `chess-piece-svg piece-${color}`;

    let body = '';
    if (type === 'k') {
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 11.63V6M20 8h5" fill="none" stroke-linejoin="miter"/>
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" stroke-linecap="butt" stroke-linejoin="miter"/>
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/>
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}"/>
          ${!isWhite ? '<path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="none" stroke="' + detail + '" stroke-width="1"/>' : ''}
        </g>`;
    } else if (type === 'q') {
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="6" cy="12" r="2.2"/>
          <circle cx="14" cy="9" r="2.2"/>
          <circle cx="22.5" cy="8" r="2.2"/>
          <circle cx="31" cy="9" r="2.2"/>
          <circle cx="39" cy="12" r="2.2"/>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}"/>
          ${!isWhite ? '<path d="M11 38.5a35 35 1 0 0 23 0" fill="none" stroke="' + detail + '" stroke-width="1"/>' : ''}
        </g>`;
    } else if (type === 'r') {
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
          <path d="M11 14h23" fill="none" stroke="${detail}" stroke-linejoin="miter"/>
          ${!isWhite ? '<path d="M14 16.5h17M14 29.5h17M12 32.5h21M10 36h25" fill="none" stroke="' + detail + '" stroke-width="1"/>' : ''}
        </g>`;
    } else if (type === 'b') {
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z" stroke-linecap="butt"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" stroke-linecap="butt"/>
          <circle cx="22.5" cy="8" r="2.5"/>
          <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke="${detail}" stroke-linejoin="miter"/>
        </g>`;
    } else if (type === 'n') {
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>
          <circle cx="9.5" cy="25.5" r=".7" fill="${detail}" stroke="${detail}"/>
          <ellipse cx="15" cy="15.75" rx="0.6" ry="1.5" transform="rotate(30 15 15.75)" fill="${detail}" stroke="${detail}"/>
          ${!isWhite ? '<path d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z" fill="' + detail + '" stroke="none" opacity="0.82"/>' : ''}
        </g>`;
    } else if (type === 'p') {
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>
          ${!isWhite ? '<path d="M13.5 36.5c4.5-1 13.5-1 18 0" fill="none" stroke="' + detail + '" stroke-width="1" opacity="0.85"/>' : ''}
        </g>`;
    }

    return `<svg class="${cls}" viewBox="0 0 45 45" aria-hidden="true">${body}</svg>`;
  }

  function getPieceInfo(type) {
    if (global.ChessI18n && typeof global.ChessI18n.getPieceInfo === 'function') {
      return global.ChessI18n.getPieceInfo(type);
    }
    return PIECE_INFO[type];
  }

  global.ChessPieces = {
    PIECE_INFO,
    getPieceInfo,
    buildPieceSVG,
  };
})(window);
