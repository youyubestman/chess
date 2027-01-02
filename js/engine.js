(function (global) {
  'use strict';

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const PIECE_NAMES_ZH = {
    k: '王',
    q: '后',
    r: '车',
    b: '象',
    n: '马',
    p: '兵',
  };
  const PIECE_VALUES = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 0,
  };

  const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const KNIGHT_OFFSETS = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  const KING_OFFSETS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1],
  ];
  const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const QUEEN_DIRS = ROOK_DIRS.concat(BISHOP_DIRS);

  function inBounds(row, col) {
    return row >= 0 && row < 8 && col >= 0 && col < 8;
  }

  function oppositeColor(color) {
    return color === 'w' ? 'b' : 'w';
  }

  function coordToAlgebraic(row, col) {
    return FILES[col] + String(8 - row);
  }

  function algebraicToCoord(sq) {
    if (!sq || sq.length !== 2) return null;
    const col = FILES.indexOf(sq[0]);
    const rank = parseInt(sq[1], 10);
    if (col === -1 || isNaN(rank) || rank < 1 || rank > 8) return null;
    return { row: 8 - rank, col };
  }

  function clonePiece(piece) {
    return piece ? { color: piece.color, type: piece.type } : null;
  }

  function cloneBoard(board) {
    return board.map((row) => row.map(clonePiece));
  }

  class ChessEngine {
    constructor(fen) {
      this.reset(fen || INITIAL_FEN);
    }

    reset(fen) {
      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      this.turn = 'w';
      this.castling = { wK: true, wQ: true, bK: true, bQ: true };
      this.enPassant = null;
      this.halfMoveClock = 0;
      this.fullMoveNumber = 1;
      this.history = [];
      this.positionCounts = Object.create(null);
      this.manualResult = null; // { status, winner, reason } for resign/draw/timeout
      this.loadFEN(fen || INITIAL_FEN);
    }

    loadFEN(fen) {
      const parts = fen.trim().split(/\s+/);
      if (parts.length < 4) {
        throw new Error('无效的 FEN 字符串: ' + fen);
      }
      const rows = parts[0].split('/');
      if (rows.length !== 8) {
        throw new Error('FEN 棋盘行数不正确');
      }

      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') {
            c += parseInt(ch, 10);
          } else {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            const type = ch.toLowerCase();
            if (!PIECE_NAMES_ZH[type] || c >= 8) {
              throw new Error('FEN 棋子格式无效: ' + ch);
            }
            this.board[r][c] = { color, type };
            c++;
          }
        }
        if (c !== 8) {
          throw new Error('FEN 第 ' + (r + 1) + ' 行列数不为 8');
        }
      }

      this.turn = parts[1] === 'b' ? 'b' : 'w';

      const castleStr = parts[2];
      this.castling = {
        wK: castleStr.includes('K'),
        wQ: castleStr.includes('Q'),
        bK: castleStr.includes('k'),
        bQ: castleStr.includes('q'),
      };

      this.enPassant = parts[3] === '-' ? null : algebraicToCoord(parts[3]);
      this.halfMoveClock = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
      this.fullMoveNumber = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
      this.history = [];
      this.manualResult = null;
      this.positionCounts = Object.create(null);

      const key = this.getPositionKey();
      this.positionCounts[key] = 1;
      this.initialFen = this.toFEN();
    }

    toFEN() {
      const rows = [];
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        let line = '';
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) {
            empty++;
          } else {
            if (empty > 0) {
              line += String(empty);
              empty = 0;
            }
            line += p.color === 'w' ? p.type.toUpperCase() : p.type;
          }
        }
        if (empty > 0) line += String(empty);
        rows.push(line);
      }

      let castle = '';
      if (this.castling.wK) castle += 'K';
      if (this.castling.wQ) castle += 'Q';
      if (this.castling.bK) castle += 'k';
      if (this.castling.bQ) castle += 'q';
      if (!castle) castle = '-';

      const ep = this.enPassant
        ? coordToAlgebraic(this.enPassant.row, this.enPassant.col)
        : '-';

      return `${rows.join('/')} ${this.turn} ${castle} ${ep} ${this.halfMoveClock} ${this.fullMoveNumber}`;
    }

    clone() {
      const copy = new ChessEngine(this.toFEN());
      copy.initialFen = this.initialFen || INITIAL_FEN;
      copy.positionCounts = Object.assign(Object.create(null), this.positionCounts);
      copy.manualResult = this.manualResult ? Object.assign({}, this.manualResult) : null;
      // History is intentionally lightweight on clones used by AI
      return copy;
    }

    getPiece(row, col) {
      if (!inBounds(row, col)) return null;
      return this.board[row][col];
    }

    findKing(color) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === color && p.type === 'k') {
            return { row: r, col: c };
          }
        }
      }
      return null;
    }

    isSquareAttacked(row, col, byColor) {
      // 1. Pawn attacks
      const pawnSourceRow = byColor === 'w' ? row + 1 : row - 1;
      if (inBounds(pawnSourceRow, col - 1)) {
        const p = this.board[pawnSourceRow][col - 1];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
      if (inBounds(pawnSourceRow, col + 1)) {
        const p = this.board[pawnSourceRow][col + 1];
        if (p && p.color === byColor && p.type === 'p') return true;
      }

      // 2. Knight attacks
      for (let i = 0; i < KNIGHT_OFFSETS.length; i++) {
        const nr = row + KNIGHT_OFFSETS[i][0];
        const nc = col + KNIGHT_OFFSETS[i][1];
        if (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p && p.color === byColor && p.type === 'n') return true;
        }
      }

      // 3. King attacks
      for (let i = 0; i < KING_OFFSETS.length; i++) {
        const kr = row + KING_OFFSETS[i][0];
        const kc = col + KING_OFFSETS[i][1];
        if (inBounds(kr, kc)) {
          const p = this.board[kr][kc];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }

      // 4. Orthogonal sliding (Rook / Queen)
      for (let i = 0; i < ROOK_DIRS.length; i++) {
        const dr = ROOK_DIRS[i][0];
        const dc = ROOK_DIRS[i][1];
        let r = row + dr;
        let c = col + dc;
        while (inBounds(r, c)) {
          const p = this.board[r][c];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
              return true;
            }
            break;
          }
          r += dr;
          c += dc;
        }
      }

      // 5. Diagonal sliding (Bishop / Queen)
      for (let i = 0; i < BISHOP_DIRS.length; i++) {
        const dr = BISHOP_DIRS[i][0];
        const dc = BISHOP_DIRS[i][1];
        let r = row + dr;
        let c = col + dc;
        while (inBounds(r, c)) {
          const p = this.board[r][c];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
              return true;
            }
            break;
          }
          r += dr;
          c += dc;
        }
      }

      return false;
    }

    isInCheck(color) {
      const targetColor = color || this.turn;
      const king = this.findKing(targetColor);
      if (!king) return false;
      return this.isSquareAttacked(king.row, king.col, oppositeColor(targetColor));
    }

    generatePseudoMovesForSquare(row, col) {
      const piece = this.board[row][col];
      if (!piece) return [];

      const moves = [];
      const color = piece.color;
      const enemy = oppositeColor(color);

      if (piece.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;

        const oneStepRow = row + dir;
        if (inBounds(oneStepRow, col) && !this.board[oneStepRow][col]) {
          if (oneStepRow === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) {
              moves.push({
                from: { row, col },
                to: { row: oneStepRow, col },
                piece: clonePiece(piece),
                captured: null,
                promotion: promo,
                isEnPassant: false,
                isCastle: null,
                isDoublePawn: false,
              });
            }
          } else {
            moves.push({
              from: { row, col },
              to: { row: oneStepRow, col },
              piece: clonePiece(piece),
              captured: null,
              promotion: null,
              isEnPassant: false,
              isCastle: null,
              isDoublePawn: false,
            });
            const twoStepRow = row + dir * 2;
            if (row === startRow && !this.board[twoStepRow][col]) {
              moves.push({
                from: { row, col },
                to: { row: twoStepRow, col },
                piece: clonePiece(piece),
                captured: null,
                promotion: null,
                isEnPassant: false,
                isCastle: null,
                isDoublePawn: true,
              });
            }
          }
        }

        // Diagonal captures & en passant
        for (const dc of [-1, 1]) {
          const nr = row + dir;
          const nc = col + dc;
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (target && target.color === enemy) {
            if (nr === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n']) {
                moves.push({
                  from: { row, col },
                  to: { row: nr, col: nc },
                  piece: clonePiece(piece),
                  captured: clonePiece(target),
                  promotion: promo,
                  isEnPassant: false,
                  isCastle: null,
                  isDoublePawn: false,
                });
              }
            } else {
              moves.push({
                from: { row, col },
                to: { row: nr, col: nc },
                piece: clonePiece(piece),
                captured: clonePiece(target),
                promotion: null,
                isEnPassant: false,
                isCastle: null,
                isDoublePawn: false,
              });
            }
          } else if (
            this.enPassant &&
            this.enPassant.row === nr &&
            this.enPassant.col === nc
          ) {
            const epCaptured = this.board[row][nc];
            if (epCaptured && epCaptured.color === enemy && epCaptured.type === 'p') {
              moves.push({
                from: { row, col },
                to: { row: nr, col: nc },
                piece: clonePiece(piece),
                captured: clonePiece(epCaptured),
                promotion: null,
                isEnPassant: true,
                isCastle: null,
                isDoublePawn: false,
              });
            }
          }
        }
      } else if (piece.type === 'n') {
        for (let i = 0; i < KNIGHT_OFFSETS.length; i++) {
          const nr = row + KNIGHT_OFFSETS[i][0];
          const nc = col + KNIGHT_OFFSETS[i][1];
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({
              from: { row, col },
              to: { row: nr, col: nc },
              piece: clonePiece(piece),
              captured: clonePiece(target),
              promotion: null,
              isEnPassant: false,
              isCastle: null,
              isDoublePawn: false,
            });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs =
          piece.type === 'b'
            ? BISHOP_DIRS
            : piece.type === 'r'
              ? ROOK_DIRS
              : QUEEN_DIRS;
        for (let i = 0; i < dirs.length; i++) {
          const dr = dirs[i][0];
          const dc = dirs[i][1];
          let nr = row + dr;
          let nc = col + dc;
          while (inBounds(nr, nc)) {
            const target = this.board[nr][nc];
            if (!target) {
              moves.push({
                from: { row, col },
                to: { row: nr, col: nc },
                piece: clonePiece(piece),
                captured: null,
                promotion: null,
                isEnPassant: false,
                isCastle: null,
                isDoublePawn: false,
              });
            } else {
              if (target.color === enemy) {
                moves.push({
                  from: { row, col },
                  to: { row: nr, col: nc },
                  piece: clonePiece(piece),
                  captured: clonePiece(target),
                  promotion: null,
                  isEnPassant: false,
                  isCastle: null,
                  isDoublePawn: false,
                });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let i = 0; i < KING_OFFSETS.length; i++) {
          const nr = row + KING_OFFSETS[i][0];
          const nc = col + KING_OFFSETS[i][1];
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({
              from: { row, col },
              to: { row: nr, col: nc },
              piece: clonePiece(piece),
              captured: clonePiece(target),
              promotion: null,
              isEnPassant: false,
              isCastle: null,
              isDoublePawn: false,
            });
          }
        }

        // Castling
        const homeRow = color === 'w' ? 7 : 0;
        if (row === homeRow && col === 4 && !this.isSquareAttacked(homeRow, 4, enemy)) {
          // Kingside
          const canK = color === 'w' ? this.castling.wK : this.castling.bK;
          const rookK = this.board[homeRow][7];
          if (
            canK &&
            rookK &&
            rookK.color === color &&
            rookK.type === 'r' &&
            !this.board[homeRow][5] &&
            !this.board[homeRow][6] &&
            !this.isSquareAttacked(homeRow, 5, enemy) &&
            !this.isSquareAttacked(homeRow, 6, enemy)
          ) {
            moves.push({
              from: { row: homeRow, col: 4 },
              to: { row: homeRow, col: 6 },
              piece: clonePiece(piece),
              captured: null,
              promotion: null,
              isEnPassant: false,
              isCastle: 'K',
              isDoublePawn: false,
            });
          }

          // Queenside
          const canQ = color === 'w' ? this.castling.wQ : this.castling.bQ;
          const rookQ = this.board[homeRow][0];
          if (
            canQ &&
            rookQ &&
            rookQ.color === color &&
            rookQ.type === 'r' &&
            !this.board[homeRow][1] &&
            !this.board[homeRow][2] &&
            !this.board[homeRow][3] &&
            !this.isSquareAttacked(homeRow, 3, enemy) &&
            !this.isSquareAttacked(homeRow, 2, enemy)
          ) {
            moves.push({
              from: { row: homeRow, col: 4 },
              to: { row: homeRow, col: 2 },
              piece: clonePiece(piece),
              captured: null,
              promotion: null,
              isEnPassant: false,
              isCastle: 'Q',
              isDoublePawn: false,
            });
          }
        }
      }

      return moves;
    }

    isMoveLegal(move) {
      const color = move.piece.color;
      const fromPiece = this.board[move.from.row][move.from.col];
      const toPiece = this.board[move.to.row][move.to.col];
      let epPiece = null;
      let castleRook = null;

      // Temporarily apply
      this.board[move.from.row][move.from.col] = null;
      this.board[move.to.row][move.to.col] = move.promotion
        ? { color, type: move.promotion }
        : fromPiece;

      if (move.isEnPassant) {
        epPiece = this.board[move.from.row][move.to.col];
        this.board[move.from.row][move.to.col] = null;
      }

      if (move.isCastle === 'K') {
        castleRook = this.board[move.from.row][7];
        this.board[move.from.row][7] = null;
        this.board[move.from.row][5] = castleRook;
      } else if (move.isCastle === 'Q') {
        castleRook = this.board[move.from.row][0];
        this.board[move.from.row][0] = null;
        this.board[move.from.row][3] = castleRook;
      }

      const legal = !this.isInCheck(color);

      // Revert temporary mutation
      this.board[move.from.row][move.from.col] = fromPiece;
      this.board[move.to.row][move.to.col] = toPiece;

      if (move.isEnPassant) {
        this.board[move.from.row][move.to.col] = epPiece;
      }
      if (move.isCastle === 'K') {
        this.board[move.from.row][5] = null;
        this.board[move.from.row][7] = castleRook;
      } else if (move.isCastle === 'Q') {
        this.board[move.from.row][3] = null;
        this.board[move.from.row][0] = castleRook;
      }

      return legal;
    }

    getLegalMovesForSquare(row, col) {
      const piece = this.board[row][col];
      if (!piece || piece.color !== this.turn) return [];
      const pseudo = this.generatePseudoMovesForSquare(row, col);
      return pseudo.filter((m) => this.isMoveLegal(m));
    }

    getAllLegalMoves(color) {
      const side = color || this.turn;
      const savedTurn = this.turn;
      this.turn = side;
      const moves = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === side) {
            const pseudo = this.generatePseudoMovesForSquare(r, c);
            for (let i = 0; i < pseudo.length; i++) {
              if (this.isMoveLegal(pseudo[i])) {
                moves.push(pseudo[i]);
              }
            }
          }
        }
      }
      this.turn = savedTurn;
      return moves;
    }

    hasLegalEnPassant() {
      if (!this.enPassant) return false;
      const ep = this.enPassant;
      const pawnRow = this.turn === 'w' ? ep.row + 1 : ep.row - 1;
      for (const dc of [-1, 1]) {
        const c = ep.col + dc;
        if (!inBounds(pawnRow, c)) continue;
        const p = this.board[pawnRow][c];
        if (p && p.color === this.turn && p.type === 'p') {
          const testMove = {
            from: { row: pawnRow, col: c },
            to: { row: ep.row, col: ep.col },
            piece: clonePiece(p),
            captured: clonePiece(this.board[pawnRow][ep.col]),
            promotion: null,
            isEnPassant: true,
            isCastle: null,
            isDoublePawn: false,
          };
          if (this.isMoveLegal(testMove)) return true;
        }
      }
      return false;
    }

    getPositionKey() {
      let s = '';
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          s += p ? (p.color === 'w' ? p.type.toUpperCase() : p.type) : '.';
        }
      }
      let castle = '';
      if (this.castling.wK) castle += 'K';
      if (this.castling.wQ) castle += 'Q';
      if (this.castling.bK) castle += 'k';
      if (this.castling.bQ) castle += 'q';
      const epStr = this.hasLegalEnPassant()
        ? coordToAlgebraic(this.enPassant.row, this.enPassant.col)
        : '-';
      return `${s}|${this.turn}|${castle || '-'}|${epStr}`;
    }

    makeMove(fromRow, fromCol, toRow, toCol, promotion) {
      if (this.manualResult) return null;
      const legalMoves = this.getLegalMovesForSquare(fromRow, fromCol);
      let chosen = null;
      for (let i = 0; i < legalMoves.length; i++) {
        const m = legalMoves[i];
        if (m.to.row === toRow && m.to.col === toCol) {
          if (m.promotion) {
            if (m.promotion === (promotion || 'q')) {
              chosen = m;
              break;
            }
          } else {
            chosen = m;
            break;
          }
        }
      }
      if (!chosen) return null;
      return this.applyLegalMove(chosen);
    }

    applyLegalMove(move) {
      // Save undo snapshot
      const snapshot = {
        board: cloneBoard(this.board),
        turn: this.turn,
        castling: Object.assign({}, this.castling),
        enPassant: this.enPassant ? { row: this.enPassant.row, col: this.enPassant.col } : null,
        halfMoveClock: this.halfMoveClock,
        fullMoveNumber: this.fullMoveNumber,
        positionKey: null, // filled after applying move
      };

      const color = move.piece.color;
      const moveNumber = this.fullMoveNumber;

      // Move piece
      this.board[move.from.row][move.from.col] = null;
      this.board[move.to.row][move.to.col] = move.promotion
        ? { color, type: move.promotion }
        : { color, type: move.piece.type };

      // En passant capture removes pawn behind target square
      if (move.isEnPassant) {
        this.board[move.from.row][move.to.col] = null;
      }

      // Castling moves rook
      if (move.isCastle === 'K') {
        const rook = this.board[move.from.row][7];
        this.board[move.from.row][7] = null;
        this.board[move.from.row][5] = rook;
      } else if (move.isCastle === 'Q') {
        const rook = this.board[move.from.row][0];
        this.board[move.from.row][0] = null;
        this.board[move.from.row][3] = rook;
      }

      // Update castling rights when king moves, rook moves, or rook is captured on home square
      if (move.piece.type === 'k') {
        if (color === 'w') {
          this.castling.wK = false;
          this.castling.wQ = false;
        } else {
          this.castling.bK = false;
          this.castling.bQ = false;
        }
      }
      if (move.from.row === 7 && move.from.col === 0) this.castling.wQ = false;
      if (move.from.row === 7 && move.from.col === 7) this.castling.wK = false;
      if (move.from.row === 0 && move.from.col === 0) this.castling.bQ = false;
      if (move.from.row === 0 && move.from.col === 7) this.castling.bK = false;

      if (move.to.row === 7 && move.to.col === 0) this.castling.wQ = false;
      if (move.to.row === 7 && move.to.col === 7) this.castling.wK = false;
      if (move.to.row === 0 && move.to.col === 0) this.castling.bQ = false;
      if (move.to.row === 0 && move.to.col === 7) this.castling.bK = false;

      // Update en passant square
      if (move.isDoublePawn) {
        this.enPassant = {
          row: (move.from.row + move.to.row) / 2,
          col: move.from.col,
        };
      } else {
        this.enPassant = null;
      }

      // Update clocks
      if (move.piece.type === 'p' || move.captured) {
        this.halfMoveClock = 0;
      } else {
        this.halfMoveClock++;
      }

      if (color === 'b') {
        this.fullMoveNumber++;
      }

      // Switch turn
      this.turn = oppositeColor(color);

      // Update repetition map
      const posKey = this.getPositionKey();
      snapshot.positionKey = posKey;
      this.positionCounts[posKey] = (this.positionCounts[posKey] || 0) + 1;

      // Check post-move status (check / checkmate)
      const givesCheck = this.isInCheck(this.turn);
      const opponentMoves = this.getAllLegalMoves(this.turn);
      const givesCheckmate = givesCheck && opponentMoves.length === 0;

      const record = {
        moveNumber,
        color,
        from: { row: move.from.row, col: move.from.col },
        to: { row: move.to.row, col: move.to.col },
        piece: clonePiece(move.piece),
        captured: clonePiece(move.captured),
        promotion: move.promotion,
        isEnPassant: move.isEnPassant,
        isCastle: move.isCastle,
        isDoublePawn: move.isDoublePawn,
        givesCheck,
        givesCheckmate,
        zhText: '',
        snapshot,
      };
      record.zhText = ChessEngine.formatMoveChinese(record);

      this.history.push(record);
      return record;
    }

    undoMove() {
      if (this.history.length === 0) return null;
      const last = this.history.pop();
      const snap = last.snapshot;

      // Decrement repetition count for the undone state
      if (snap.positionKey && this.positionCounts[snap.positionKey]) {
        this.positionCounts[snap.positionKey]--;
        if (this.positionCounts[snap.positionKey] <= 0) {
          delete this.positionCounts[snap.positionKey];
        }
      }

      this.board = snap.board;
      this.turn = snap.turn;
      this.castling = snap.castling;
      this.enPassant = snap.enPassant;
      this.halfMoveClock = snap.halfMoveClock;
      this.fullMoveNumber = snap.fullMoveNumber;
      this.manualResult = null;
      return last;
    }

    // Fast in-place move/unmake for AI search (does not build Chinese descriptions or clone boards)
    makeSearchMove(move) {
      const undo = {
        capturedBoardPiece: this.board[move.to.row][move.to.col],
        epPiece: move.isEnPassant ? this.board[move.from.row][move.to.col] : null,
        castling: {
          wK: this.castling.wK,
          wQ: this.castling.wQ,
          bK: this.castling.bK,
          bQ: this.castling.bQ,
        },
        enPassant: this.enPassant,
        halfMoveClock: this.halfMoveClock,
        fullMoveNumber: this.fullMoveNumber,
        turn: this.turn,
      };

      const color = move.piece.color;
      const movingPiece = this.board[move.from.row][move.from.col];
      this.board[move.from.row][move.from.col] = null;
      this.board[move.to.row][move.to.col] = move.promotion
        ? { color, type: move.promotion }
        : movingPiece;

      if (move.isEnPassant) {
        this.board[move.from.row][move.to.col] = null;
      }
      if (move.isCastle === 'K') {
        this.board[move.from.row][5] = this.board[move.from.row][7];
        this.board[move.from.row][7] = null;
      } else if (move.isCastle === 'Q') {
        this.board[move.from.row][3] = this.board[move.from.row][0];
        this.board[move.from.row][0] = null;
      }

      if (move.piece.type === 'k') {
        if (color === 'w') {
          this.castling.wK = false;
          this.castling.wQ = false;
        } else {
          this.castling.bK = false;
          this.castling.bQ = false;
        }
      }
      if (move.from.row === 7 && move.from.col === 0) this.castling.wQ = false;
      if (move.from.row === 7 && move.from.col === 7) this.castling.wK = false;
      if (move.from.row === 0 && move.from.col === 0) this.castling.bQ = false;
      if (move.from.row === 0 && move.from.col === 7) this.castling.bK = false;
      if (move.to.row === 7 && move.to.col === 0) this.castling.wQ = false;
      if (move.to.row === 7 && move.to.col === 7) this.castling.wK = false;
      if (move.to.row === 0 && move.to.col === 0) this.castling.bQ = false;
      if (move.to.row === 0 && move.to.col === 7) this.castling.bK = false;

      this.enPassant = move.isDoublePawn
        ? { row: (move.from.row + move.to.row) / 2, col: move.from.col }
        : null;

      if (move.piece.type === 'p' || move.captured) {
        this.halfMoveClock = 0;
      } else {
        this.halfMoveClock++;
      }
      if (color === 'b') this.fullMoveNumber++;
      this.turn = oppositeColor(color);

      return undo;
    }

    unmakeSearchMove(move, undo) {
      this.turn = undo.turn;
      this.castling = undo.castling;
      this.enPassant = undo.enPassant;
      this.halfMoveClock = undo.halfMoveClock;
      this.fullMoveNumber = undo.fullMoveNumber;

      const color = move.piece.color;
      this.board[move.from.row][move.from.col] = move.promotion
        ? { color, type: 'p' }
        : this.board[move.to.row][move.to.col];
      this.board[move.to.row][move.to.col] = undo.capturedBoardPiece;

      if (move.isEnPassant) {
        this.board[move.from.row][move.to.col] = undo.epPiece;
      }
      if (move.isCastle === 'K') {
        this.board[move.from.row][7] = this.board[move.from.row][5];
        this.board[move.from.row][5] = null;
      } else if (move.isCastle === 'Q') {
        this.board[move.from.row][0] = this.board[move.from.row][3];
        this.board[move.from.row][3] = null;
      }
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') {
            pieces.push({ color: p.color, type: p.type, sqColor: (r + c) % 2 });
          }
        }
      }
      // K vs K
      if (pieces.length === 0) return true;
      // K+B vs K or K+N vs K
      if (pieces.length === 1) {
        return pieces[0].type === 'b' || pieces[0].type === 'n';
      }
      // K+B vs K+B with bishops on same square color
      if (pieces.length === 2) {
        if (
          pieces[0].type === 'b' &&
          pieces[1].type === 'b' &&
          pieces[0].color !== pieces[1].color &&
          pieces[0].sqColor === pieces[1].sqColor
        ) {
          return true;
        }
      }
      return false;
    }

    getGameStatus() {
      if (this.manualResult) {
        return Object.assign({ isOver: true }, this.manualResult);
      }

      const legalMoves = this.getAllLegalMoves(this.turn);
      const inCheck = this.isInCheck(this.turn);

      if (legalMoves.length === 0) {
        if (inCheck) {
          const winner = oppositeColor(this.turn);
          return {
            isOver: true,
            status: 'checkmate',
            winner,
            reason: winner === 'w' ? '白方绝杀获胜！' : '黑方绝杀获胜！',
          };
        }
        return {
          isOver: true,
          status: 'stalemate',
          winner: null,
          reason: '逼和！当前无路可走且未被将军，双方握手言和。',
        };
      }

      if (this.isInsufficientMaterial()) {
        return {
          isOver: true,
          status: 'insufficient',
          winner: null,
          reason: '子力不足，无法将死对方，本局自动和棋。',
        };
      }

      const key = this.getPositionKey();
      if ((this.positionCounts[key] || 0) >= 3) {
        return {
          isOver: true,
          status: 'threefold',
          winner: null,
          reason: '三次重复相同局面，本局判定和棋。',
        };
      }

      if (this.halfMoveClock >= 100) {
        return {
          isOver: true,
          status: 'fiftyMove',
          winner: null,
          reason: '连续五十回合未吃子且未动兵，本局判定和棋。',
        };
      }

      return {
        isOver: false,
        status: inCheck ? 'check' : 'playing',
        winner: null,
        reason: inCheck ? '将军！请立即保护国王！' : '',
      };
    }

    resign(loserColor) {
      const winner = oppositeColor(loserColor);
      this.manualResult = {
        status: 'resign',
        winner,
        reason: (loserColor === 'w' ? '白方' : '黑方') + '认输，' + (winner === 'w' ? '白方' : '黑方') + '获胜！',
      };
      return this.getGameStatus();
    }

    declareDraw(reason) {
      this.manualResult = {
        status: 'draw',
        winner: null,
        reason: reason || '双方协议和棋，势均力敌！',
      };
      return this.getGameStatus();
    }

    declareTimeout(loserColor) {
      const winner = oppositeColor(loserColor);
      this.manualResult = {
        status: 'timeout',
        winner,
        reason: (loserColor === 'w' ? '白方' : '黑方') + '超时，' + (winner === 'w' ? '白方' : '黑方') + '获胜！',
      };
      return this.getGameStatus();
    }

    getCapturedAndMaterial() {
      // Standard starting counts
      const capturedByWhite = []; // black pieces captured by white
      const capturedByBlack = []; // white pieces captured by black

      for (let i = 0; i < this.history.length; i++) {
        const rec = this.history[i];
        if (rec.captured) {
          if (rec.color === 'w') {
            capturedByWhite.push(rec.captured.type);
          } else {
            capturedByBlack.push(rec.captured.type);
          }
        }
      }

      const sortOrder = { q: 1, r: 2, b: 3, n: 4, p: 5 };
      capturedByWhite.sort((a, b) => sortOrder[a] - sortOrder[b]);
      capturedByBlack.sort((a, b) => sortOrder[a] - sortOrder[b]);

      // Compute real on-board material difference (handles promotions accurately!)
      let whiteScore = 0;
      let blackScore = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) continue;
          const val = PIECE_VALUES[p.type] || 0;
          if (p.color === 'w') whiteScore += val;
          else blackScore += val;
        }
      }

      return {
        capturedByWhite,
        capturedByBlack,
        whiteAdvantage: Math.max(0, whiteScore - blackScore),
        blackAdvantage: Math.max(0, blackScore - whiteScore),
      };
    }

    isPromotionMove(fromRow, fromCol, toRow, toCol) {
      const piece = this.board[fromRow][fromCol];
      if (!piece || piece.type !== 'p') return false;
      const promoRow = piece.color === 'w' ? 0 : 7;
      if (toRow !== promoRow) return false;
      const legal = this.getLegalMovesForSquare(fromRow, fromCol);
      return legal.some((m) => m.to.row === toRow && m.to.col === toCol && m.promotion);
    }

    static formatMoveChinese(rec) {
      const fromSq = coordToAlgebraic(rec.from.row, rec.from.col);
      const toSq = coordToAlgebraic(rec.to.row, rec.to.col);
      const pName = PIECE_NAMES_ZH[rec.piece.type];
      let text = '';

      if (rec.isCastle === 'K') {
        text = '王车短易位';
      } else if (rec.isCastle === 'Q') {
        text = '王车长易位';
      } else if (rec.isEnPassant) {
        text = `${pName} ${fromSq} 吃 ${toSq}（过路兵）`;
      } else if (rec.captured) {
        const capName = PIECE_NAMES_ZH[rec.captured.type];
        text = `${pName} ${fromSq} 吃${capName}${toSq}`;
      } else {
        text = `${pName} ${fromSq} → ${toSq}`;
      }

      if (rec.promotion) {
        text += ` 升变为${PIECE_NAMES_ZH[rec.promotion]}`;
      }
      if (rec.givesCheckmate) {
        text += ' · 绝杀!';
      } else if (rec.givesCheck) {
        text += ' · 将军';
      }
      return text;
    }
  }

  ChessEngine.FILES = FILES;
  ChessEngine.PIECE_NAMES_ZH = PIECE_NAMES_ZH;
  ChessEngine.PIECE_VALUES = PIECE_VALUES;
  ChessEngine.INITIAL_FEN = INITIAL_FEN;
  ChessEngine.coordToAlgebraic = coordToAlgebraic;
  ChessEngine.algebraicToCoord = algebraicToCoord;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessEngine;
  } else {
    global.ChessEngine = ChessEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
