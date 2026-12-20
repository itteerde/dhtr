/**
 * ============================================================================
 * CONFIGURATION
 * ============================================================================
 */
const CONFIG = {
    flagScope: "world",       // "world" or a specific module ID (e.g., "my-chess-module")
    flagKey: "chessBoard",    // Key name stored on the User and ChatMessage documents
    windowTitle: "Foundry Chess",
    lightSquareColor: "#f0d9b5",
    darkSquareColor: "#b58863",
    selectedColor: "#f6f669",
    lastMoveLightColor: "#cdd26a",
    lastMoveDarkColor: "#aaa23a",
    checkColor: "#e53935"
};

/**
 * ============================================================================
 * CHESS CONSTANTS & FEN SERIALIZATION (STANDARD CORRESPONDENCE FORMAT)
 * ============================================================================
 */
const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const PIECE_UNICODE = {
    K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙",
    k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟"
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

function coordToAlgebraic(r, c) {
    return `${FILES[c]}${RANKS[r]}`;
}

function algebraicToCoord(sq) {
    if (!sq || sq === "-") return null;
    const c = FILES.indexOf(sq[0]);
    const r = RANKS.indexOf(sq[1]);
    return (r >= 0 && c >= 0) ? { r, c } : null;
}

function stateToFEN(state) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
        let rowStr = "";
        let empty = 0;
        for (let c = 0; c < 8; c++) {
            const p = state.board[r][c];
            if (!p) {
                empty++;
            } else {
                if (empty > 0) { rowStr += empty; empty = 0; }
                rowStr += p;
            }
        }
        if (empty > 0) rowStr += empty;
        rows.push(rowStr);
    }

    let castlingStr = "";
    if (state.castling.wK) castlingStr += "K";
    if (state.castling.wQ) castlingStr += "Q";
    if (state.castling.bK) castlingStr += "k";
    if (state.castling.bQ) castlingStr += "q";
    if (!castlingStr) castlingStr = "-";

    const epStr = state.enPassant ? coordToAlgebraic(state.enPassant.r, state.enPassant.c) : "-";
    return `${rows.join("/")} ${state.turn} ${castlingStr} ${epStr} ${state.halfMoveClock} ${state.fullMoveNumber}`;
}

function getPositionKey(state) {
    return stateToFEN(state).split(" ").slice(0, 4).join(" ");
}

function parseFEN(fen) {
    const parts = (fen || INITIAL_FEN).trim().split(/\s+/);
    const rankStrings = parts[0].split("/");
    const board = Array.from({ length: 8 }, () => Array(8).fill(null));

    for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rankStrings[r]) {
            if (/\d/.test(ch)) {
                c += Number(ch);
            } else {
                board[r][c++] = ch;
            }
        }
    }

    const turn = parts[1] === "b" ? "b" : "w";
    const cStr = parts[2] || "-";
    const castling = {
        wK: cStr.includes("K"),
        wQ: cStr.includes("Q"),
        bK: cStr.includes("k"),
        bQ: cStr.includes("q")
    };
    const enPassant = algebraicToCoord(parts[3]);
    const halfMoveClock = Number(parts[4]) || 0;
    const fullMoveNumber = Number(parts[5]) || 1;

    return { board, turn, castling, enPassant, halfMoveClock, fullMoveNumber };
}

/**
 * ============================================================================
 * STATE MANAGEMENT (USER FLAGS, PREFERENCES & CHAT SYNC)
 * ============================================================================
 */
function getDefaultState() {
    const base = parseFEN(INITIAL_FEN);
    const state = {
        ...base,
        fen: INITIAL_FEN,
        positionHistory: [],
        pgnMoves: [],
        repetitionCount: 1,
        status: "playing",
        statusMessage: "",
        lastMove: null,
        lastMoveCoords: null,
        // Local user UI preferences (preserved across board syncs & resets)
        flipped: false,
        whisperTo: "" // "" = Public chat, or a Foundry User ID
    };
    state.positionHistory.push(getPositionKey(state));
    return state;
}

function hydrateState(saved, existingPrefs = null) {
    if (!saved) return getDefaultState();
    const base = saved.fen ? parseFEN(saved.fen) : parseFEN(INITIAL_FEN);
    if (!saved.fen && saved.board) base.board = foundry.utils.deepClone(saved.board);

    const state = {
        ...base,
        fen: saved.fen || stateToFEN(base),
        positionHistory: Array.isArray(saved.positionHistory) ? [...saved.positionHistory] : [],
        pgnMoves: Array.isArray(saved.pgnMoves) ? [...saved.pgnMoves] : [],
        repetitionCount: saved.repetitionCount || 1,
        status: saved.status || "playing",
        statusMessage: saved.statusMessage || "",
        lastMove: saved.lastMove || null,
        lastMoveCoords: saved.lastMoveCoords || null,
        flipped: existingPrefs ? Boolean(existingPrefs.flipped) : Boolean(saved.flipped),
        whisperTo: existingPrefs ? (existingPrefs.whisperTo || "") : (saved.whisperTo || "")
    };

    if (state.positionHistory.length === 0) {
        state.positionHistory.push(getPositionKey(state));
    }
    return state;
}

// Serialize game state + user preferences for the User flag
function serializeForUserFlag(state) {
    return {
        fen: stateToFEN(state),
        positionHistory: state.positionHistory,
        pgnMoves: state.pgnMoves,
        repetitionCount: state.repetitionCount,
        status: state.status,
        statusMessage: state.statusMessage,
        lastMove: state.lastMove,
        lastMoveCoords: state.lastMoveCoords,
        flipped: Boolean(state.flipped),
        whisperTo: state.whisperTo || ""
    };
}

// Serialize game state only for ChatMessage flags (so pulling doesn't overwrite opponent's orientation/whisper settings)
function serializeForChatFlag(state) {
    return {
        fen: stateToFEN(state),
        positionHistory: state.positionHistory,
        pgnMoves: state.pgnMoves,
        repetitionCount: state.repetitionCount,
        status: state.status,
        statusMessage: state.statusMessage,
        lastMove: state.lastMove,
        lastMoveCoords: state.lastMoveCoords
    };
}

function loadUserState() {
    const saved = game.user.getFlag(CONFIG.flagScope, CONFIG.flagKey);
    return hydrateState(saved);
}

async function saveUserState(state) {
    await game.user.setFlag(CONFIG.flagScope, CONFIG.flagKey, serializeForUserFlag(state));
}

function findLatestChatState(currentPrefs) {
    const messages = game.messages.contents;
    for (let i = messages.length - 1; i >= 0; i--) {
        const flagData = messages[i].getFlag(CONFIG.flagScope, CONFIG.flagKey);
        if (flagData && (flagData.fen || flagData.board)) {
            return hydrateState(flagData, currentPrefs);
        }
    }
    return null;
}

/**
 * ============================================================================
 * FIDE-COMPLIANT CHESS RULES ENGINE
 * ============================================================================
 */
function isWhite(piece) {
    return Boolean(piece) && piece === piece.toUpperCase();
}

function pieceColor(piece) {
    if (!piece) return null;
    return isWhite(piece) ? "w" : "b";
}

function isSameColor(p1, p2) {
    if (!p1 || !p2) return false;
    return isWhite(p1) === isWhite(p2);
}

function cloneBoard(board) {
    return board.map(row => row.slice());
}

function isPathClear(board, r1, c1, r2, c2) {
    const dr = Math.sign(r2 - r1);
    const dc = Math.sign(c2 - c1);
    let r = r1 + dr;
    let c = c1 + dc;
    while (r !== r2 || c !== c2) {
        if (board[r][c] !== null) return false;
        r += dr;
        c += dc;
    }
    return true;
}

function findKing(board, color) {
    const kingChar = color === "w" ? "K" : "k";
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            if (board[r][c] === kingChar) return { r, c };
        }
    }
    return null;
}

function isSquareAttacked(board, r, c, attackerColor) {
    for (let sr = 0; sr < 8; sr++) {
        for (let sc = 0; sc < 8; sc++) {
            const p = board[sr][sc];
            if (!p || pieceColor(p) !== attackerColor) continue;

            const dr = r - sr;
            const dc = c - sc;
            const absDr = Math.abs(dr);
            const absDc = Math.abs(dc);
            const type = p.toLowerCase();

            if (type === "p") {
                const dir = attackerColor === "w" ? -1 : 1;
                if (dr === dir && absDc === 1) return true;
            } else if (type === "n") {
                if ((absDr === 2 && absDc === 1) || (absDr === 1 && absDc === 2)) return true;
            } else if (type === "k") {
                if (absDr <= 1 && absDc <= 1) return true;
            } else if (type === "r") {
                if ((dr === 0 || dc === 0) && isPathClear(board, sr, sc, r, c)) return true;
            } else if (type === "b") {
                if (absDr === absDc && isPathClear(board, sr, sc, r, c)) return true;
            } else if (type === "q") {
                if ((dr === 0 || dc === 0 || absDr === absDc) && isPathClear(board, sr, sc, r, c)) return true;
            }
        }
    }
    return false;
}

function isInCheck(board, color) {
    const king = findKing(board, color);
    if (!king) return false;
    const enemy = color === "w" ? "b" : "w";
    return isSquareAttacked(board, king.r, king.c, enemy);
}

function getLegalMovesForSquare(state, r1, c1) {
    const board = state.board;
    const piece = board[r1][c1];
    if (!piece) return [];

    const color = pieceColor(piece);
    const enemy = color === "w" ? "b" : "w";
    const type = piece.toLowerCase();
    const candidates = [];

    const addCandidate = (r2, c2, special = null) => {
        if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) return;
        const target = board[r2][c2];
        if (target && isSameColor(piece, target)) return;
        candidates.push({ r1, c1, r2, c2, special });
    };

    if (type === "p") {
        const dir = color === "w" ? -1 : 1;
        const startRow = color === "w" ? 6 : 1;
        const promoRow = color === "w" ? 0 : 7;

        if (r1 + dir >= 0 && r1 + dir <= 7 && !board[r1 + dir][c1]) {
            addCandidate(r1 + dir, c1, (r1 + dir === promoRow) ? "promotion" : null);
            if (r1 === startRow && !board[r1 + 2 * dir][c1]) {
                addCandidate(r1 + 2 * dir, c1, "doublePawn");
            }
        }

        for (const dc of [-1, 1]) {
            const r2 = r1 + dir;
            const c2 = c1 + dc;
            if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
            const target = board[r2][c2];
            if (target && !isSameColor(piece, target)) {
                addCandidate(r2, c2, (r2 === promoRow) ? "promotion" : null);
            } else if (state.enPassant && state.enPassant.r === r2 && state.enPassant.c === c2) {
                addCandidate(r2, c2, "enPassant");
            }
        }
    } else if (type === "n") {
        const jumps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (const [dr, dc] of jumps) addCandidate(r1 + dr, c1 + dc);
    } else if (type === "k") {
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                if (dr !== 0 || dc !== 0) addCandidate(r1 + dr, c1 + dc);
            }
        }

        const homeRow = color === "w" ? 7 : 0;
        if (r1 === homeRow && c1 === 4 && !isInCheck(board, color)) {
            const canKingSide = color === "w" ? state.castling.wK : state.castling.bK;
            const canQueenSide = color === "w" ? state.castling.wQ : state.castling.bQ;
            const rookChar = color === "w" ? "R" : "r";

            if (
                canKingSide &&
                board[homeRow][7] === rookChar &&
                !board[homeRow][5] &&
                !board[homeRow][6] &&
                !isSquareAttacked(board, homeRow, 5, enemy) &&
                !isSquareAttacked(board, homeRow, 6, enemy)
            ) {
                addCandidate(homeRow, 6, "castleK");
            }

            if (
                canQueenSide &&
                board[homeRow][0] === rookChar &&
                !board[homeRow][3] &&
                !board[homeRow][2] &&
                !board[homeRow][1] &&
                !isSquareAttacked(board, homeRow, 3, enemy) &&
                !isSquareAttacked(board, homeRow, 2, enemy)
            ) {
                addCandidate(homeRow, 2, "castleQ");
            }
        }
    } else {
        const dirs = [];
        if (type === "r" || type === "q") dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        if (type === "b" || type === "q") dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        for (const [dr, dc] of dirs) {
            let r = r1 + dr;
            let c = c1 + dc;
            while (r >= 0 && r <= 7 && c >= 0 && c <= 7) {
                const target = board[r][c];
                if (!target) {
                    addCandidate(r, c);
                } else {
                    if (!isSameColor(piece, target)) addCandidate(r, c);
                    break;
                }
                r += dr;
                c += dc;
            }
        }
    }

    return candidates.filter(move => {
        const simBoard = applyMoveToBoard(board, move, "q");
        return !isInCheck(simBoard, color);
    });
}

function getAllLegalMoves(state, color) {
    const moves = [];
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            if (pieceColor(state.board[r][c]) === color) {
                moves.push(...getLegalMovesForSquare(state, r, c));
            }
        }
    }
    return moves;
}

function applyMoveToBoard(board, move, promotionChoice = "q") {
    const next = cloneBoard(board);
    const piece = next[move.r1][move.c1];
    const color = pieceColor(piece);

    next[move.r2][move.c2] = piece;
    next[move.r1][move.c1] = null;

    if (move.special === "enPassant") {
        next[move.r1][move.c2] = null;
    } else if (move.special === "castleK") {
        next[move.r1][5] = next[move.r1][7];
        next[move.r1][7] = null;
    } else if (move.special === "castleQ") {
        next[move.r1][3] = next[move.r1][0];
        next[move.r1][0] = null;
    } else if (move.special === "promotion") {
        next[move.r2][move.c2] = color === "w" ? promotionChoice.toUpperCase() : promotionChoice.toLowerCase();
    }

    return next;
}

function hasInsufficientMaterial(board) {
    const pieces = [];
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.toLowerCase() !== "k") {
                pieces.push({ type: p.toLowerCase(), sqColor: (r + c) % 2 });
            }
        }
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].type === "b" || pieces[0].type === "n")) return true;
    if (
        pieces.length === 2 &&
        pieces[0].type === "b" &&
        pieces[1].type === "b" &&
        pieces[0].sqColor === pieces[1].sqColor
    ) {
        return true;
    }
    return false;
}

function buildSAN(state, move, isCapture, promotionChoice) {
    if (move.special === "castleK") return "O-O";
    if (move.special === "castleQ") return "O-O-O";

    const movingPiece = state.board[move.r1][move.c1];
    const type = movingPiece.toLowerCase();
    const dest = coordToAlgebraic(move.r2, move.c2);

    if (type === "p") {
        const prefix = isCapture ? `${FILES[move.c1]}x` : "";
        const promo = move.special === "promotion" ? `=${promotionChoice.toUpperCase()}` : "";
        return `${prefix}${dest}${promo}`;
    }

    const peers = [];
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            if ((r !== move.r1 || c !== move.c1) && state.board[r][c] === movingPiece) {
                const peerMoves = getLegalMovesForSquare(state, r, c);
                if (peerMoves.some(pm => pm.r2 === move.r2 && pm.c2 === move.c2)) {
                    peers.push({ r, c });
                }
            }
        }
    }

    let disambig = "";
    if (peers.length > 0) {
        const sameFile = peers.some(p => p.c === move.c1);
        const sameRank = peers.some(p => p.r === move.r1);
        if (!sameFile) disambig = FILES[move.c1];
        else if (!sameRank) disambig = RANKS[move.r1];
        else disambig = coordToAlgebraic(move.r1, move.c1);
    }

    return `${type.toUpperCase()}${disambig}${isCapture ? "x" : ""}${dest}`;
}

function formatPGNMovetext(pgnMoves) {
    const tokens = [];
    for (let i = 0; i < pgnMoves.length; i += 2) {
        const moveNum = Math.floor(i / 2) + 1;
        const whiteMove = pgnMoves[i];
        const blackMove = pgnMoves[i + 1];
        tokens.push(blackMove ? `${moveNum}. ${whiteMove} ${blackMove}` : `${moveNum}. ${whiteMove}`);
    }
    return tokens.join(" ");
}

function executeMove(state, move, promotionChoice = "q") {
    const movingPiece = state.board[move.r1][move.c1];
    const capturedPiece = state.board[move.r2][move.c2];
    const color = pieceColor(movingPiece);
    const type = movingPiece.toLowerCase();
    const isCapture = Boolean(capturedPiece) || move.special === "enPassant";

    let san = buildSAN(state, move, isCapture, promotionChoice);

    if (type === "p" || isCapture) {
        state.halfMoveClock = 0;
    } else {
        state.halfMoveClock += 1;
    }

    if (movingPiece === "K") { state.castling.wK = false; state.castling.wQ = false; }
    if (movingPiece === "k") { state.castling.bK = false; state.castling.bQ = false; }
    if (move.r1 === 7 && move.c1 === 0) state.castling.wQ = false;
    if (move.r1 === 7 && move.c1 === 7) state.castling.wK = false;
    if (move.r1 === 0 && move.c1 === 0) state.castling.bQ = false;
    if (move.r1 === 0 && move.c1 === 7) state.castling.bK = false;
    if (move.r2 === 7 && move.c2 === 0) state.castling.wQ = false;
    if (move.r2 === 7 && move.c2 === 7) state.castling.wK = false;
    if (move.r2 === 0 && move.c2 === 0) state.castling.bQ = false;
    if (move.r2 === 0 && move.c2 === 7) state.castling.bK = false;

    if (move.special === "doublePawn") {
        state.enPassant = { r: (move.r1 + move.r2) / 2, c: move.c1 };
    } else {
        state.enPassant = null;
    }

    state.board = applyMoveToBoard(state.board, move, promotionChoice);

    const nextTurn = color === "w" ? "b" : "w";
    if (color === "b") state.fullMoveNumber += 1;
    state.turn = nextTurn;

    const posKey = getPositionKey(state);
    state.positionHistory.push(posKey);
    const repCount = state.positionHistory.filter(k => k === posKey).length;
    state.repetitionCount = repCount;

    const inCheck = isInCheck(state.board, nextTurn);
    const legalReplies = getAllLegalMoves(state, nextTurn);

    if (legalReplies.length === 0) {
        if (inCheck) {
            san += "#";
            state.status = "checkmate";
            state.statusMessage = `Checkmate! ${color === "w" ? "White" : "Black"} wins!`;
        } else {
            state.status = "stalemate";
            state.statusMessage = "Draw by Stalemate!";
        }
    } else if (repCount >= 5) {
        if (inCheck) san += "+";
        state.status = "draw";
        state.statusMessage = "Automatic Draw (Fivefold Repetition)!";
    } else if (state.halfMoveClock >= 150) {
        if (inCheck) san += "+";
        state.status = "draw";
        state.statusMessage = "Automatic Draw (75-Move Rule)!";
    } else if (hasInsufficientMaterial(state.board)) {
        state.status = "draw";
        state.statusMessage = "Draw by Insufficient Material!";
    } else {
        if (inCheck) san += "+";
        state.status = "playing";
        state.statusMessage = inCheck ? "Check!" : "";
    }

    state.pgnMoves.push(san);
    state.lastMove = san;
    state.lastMoveCoords = { r1: move.r1, c1: move.c1, r2: move.r2, c2: move.c2 };
    state.fen = stateToFEN(state);
}

/**
 * ============================================================================
 * PROMOTION PICKER DIALOG
 * ============================================================================
 */
async function promptPromotionChoice(color) {
    const options = color === "w"
        ? [{ code: "Q", label: "Queen" }, { code: "R", label: "Rook" }, { code: "B", label: "Bishop" }, { code: "N", label: "Knight" }]
        : [{ code: "q", label: "Queen" }, { code: "r", label: "Rook" }, { code: "b", label: "Bishop" }, { code: "n", label: "Knight" }];

    return await foundry.applications.api.DialogV2.wait({
        window: { title: "Promote Pawn" },
        position: { width: 320 },
        content: `<p style="text-align:center; margin:4px 0 8px;">Choose a piece to promote your pawn to:</p>`,
        buttons: options.map(opt => ({
            action: opt.code.toLowerCase(),
            label: `${PIECE_UNICODE[opt.code]} ${opt.label}`,
            default: opt.code.toLowerCase() === "q"
        })),
        close: () => null
    });
}

/**
 * ============================================================================
 * UI & DIALOG RENDERING (100% INLINE STYLES FOR FOUNDRY SANITIZER)
 * ============================================================================
 */
let gameState = loadUserState();
let selectedSquare = null;
let cachedLegalMoves = [];

function escapeHTML(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function buildBoardHTML(state, selected, legalMoves) {
    const turnLabel = state.status === "playing"
        ? `${state.turn === "w" ? "White" : "Black"} to Move`
        : state.statusMessage;

    const fullMoves = Math.floor(state.halfMoveClock / 2);
    const canClaim50 = state.status === "playing" && state.halfMoveClock >= 100;
    const canClaim3x = state.status === "playing" && state.repetitionCount >= 3;
    const kingInCheck = isInCheck(state.board, state.turn) ? findKing(state.board, state.turn) : null;

    const legalTargetMap = new Map();
    for (const m of legalMoves) {
        legalTargetMap.set(`${m.r2},${m.c2}`, m);
    }

    // Row and column iteration order respects board flip state
    const rowOrder = state.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const colOrder = state.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

    // Validate saved whisper target still exists in game.users
    const validWhisperUser = state.whisperTo ? game.users.get(state.whisperTo) : null;
    const activeWhisperId = validWhisperUser ? validWhisperUser.id : "";

    let userOptionsHTML = `<option value="" ${activeWhisperId === "" ? "selected" : ""}>Public (Everyone)</option>`;
    for (const u of game.users.contents) {
        if (u.id === game.user.id) continue;
        const isSelected = u.id === activeWhisperId ? "selected" : "";
        const statusDot = u.active ? "●" : "○";
        userOptionsHTML += `<option value="${u.id}" ${isSelected}>${statusDot} ${escapeHTML(u.name)}</option>`;
    }

    let html = `
    <div class="fchess-container" style="display:flex; flex-direction:column; align-items:center; gap:6px; width:360px; margin:0 auto;">
      <div style="font-weight:bold; font-size:14px; display:flex; justify-content:space-between; width:356px; padding:0 2px;">
        <span style="${state.status !== "playing" ? "color:#e53935;" : ""}">${turnLabel}</span>
        <span>${state.lastMove ? `Last: ${state.lastMove}` : "New Game"}</span>
      </div>
      <div style="font-size:11px; color:#aaa; display:flex; justify-content:space-between; width:356px; padding:0 2px;">
        <span>Move ${state.fullMoveNumber} • 50-Move: ${fullMoves}/50 (${state.halfMoveClock}p) • Rep: ${state.repetitionCount}x</span>
        <span>${state.statusMessage && state.status === "playing" ? `<b style="color:#ff5252;">${state.statusMessage}</b>` : ""}</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(8, 44px); grid-template-rows:repeat(8, 44px); width:356px; height:356px; border:2px solid #222; box-sizing:border-box; user-select:none;">
  `;

    for (let vi = 0; vi < 8; vi++) {
        const r = rowOrder[vi];
        for (let vj = 0; vj < 8; vj++) {
            const c = colOrder[vj];
            const isLight = (r + c) % 2 === 0;
            const piece = state.board[r][c];
            const isSelected = selected && selected.r === r && selected.c === c;
            const isLast = state.lastMoveCoords && (
                (state.lastMoveCoords.r1 === r && state.lastMoveCoords.c1 === c) ||
                (state.lastMoveCoords.r2 === r && state.lastMoveCoords.c2 === c)
            );
            const isCheckedKing = kingInCheck && kingInCheck.r === r && kingInCheck.c === c;
            const legalMove = legalTargetMap.get(`${r},${c}`);

            let bgColor = isLight ? CONFIG.lightSquareColor : CONFIG.darkSquareColor;
            if (isLast) bgColor = isLight ? CONFIG.lastMoveLightColor : CONFIG.lastMoveDarkColor;
            if (isSelected) bgColor = CONFIG.selectedColor;
            if (isCheckedKing) bgColor = CONFIG.checkColor;

            let extraStyle = "";
            if (isSelected) {
                extraStyle = "box-shadow:inset 0 0 0 3px #d32f2f;";
            } else if (legalMove && (piece || legalMove.special === "enPassant")) {
                extraStyle = "box-shadow:inset 0 0 0 3px rgba(211, 47, 47, 0.85);";
            }

            // Rank label on left-most visual column; File label on bottom-most visual row
            const labelColor = isLight ? CONFIG.darkSquareColor : CONFIG.lightSquareColor;
            const rankLabel = vj === 0
                ? `<span style="position:absolute; top:1px; left:2px; font-size:9px; font-weight:bold; line-height:1; color:${labelColor}; pointer-events:none;">${RANKS[r]}</span>`
                : "";
            const fileLabel = vi === 7
                ? `<span style="position:absolute; bottom:1px; right:2px; font-size:9px; font-weight:bold; line-height:1; color:${labelColor}; pointer-events:none;">${FILES[c]}</span>`
                : "";

            let innerContent = "";
            if (piece) {
                const pieceStyle = isWhite(piece)
                    ? "color:#ffffff; text-shadow:0 0 2px #000, 0 0 3px #000;"
                    : "color:#111111;";
                innerContent = `<span style="line-height:1; pointer-events:none; ${pieceStyle}">${PIECE_UNICODE[piece]}</span>`;
            } else if (legalMove) {
                innerContent = `<span style="width:12px; height:12px; border-radius:50%; background:rgba(0,0,0,0.28); pointer-events:none;"></span>`;
            }

            html += `
        <div class="fchess-sq" data-r="${r}" data-c="${c}"
             style="position:relative; width:44px; height:44px; background-color:${bgColor}; ${extraStyle} display:flex; align-items:center; justify-content:center; font-size:32px; cursor:pointer; box-sizing:border-box;">
          ${rankLabel}
          ${innerContent}
          ${fileLabel}
        </div>
      `;
        }
    }

    html += `</div>`;

    if (canClaim3x) {
        html += `
      <div style="width:356px;">
        <button type="button" data-fchess-action="claim3x" style="width:100%; font-size:12px; font-weight:bold; cursor:pointer; padding:5px; background:#cff4fc; color:#055160; border:1px solid #b6effb;">
          <i class="fas fa-handshake"></i> Claim Threefold Repetition Draw (Occurred ${state.repetitionCount}×)
        </button>
      </div>
    `;
    }

    if (canClaim50) {
        html += `
      <div style="width:356px;">
        <button type="button" data-fchess-action="claim50" style="width:100%; font-size:12px; font-weight:bold; cursor:pointer; padding:5px; background:#fff3cd; color:#664d03; border:1px solid #ffecb5;">
          <i class="fas fa-handshake"></i> Claim 50-Move Rule Draw (${fullMoves}/50 moves without push/capture)
        </button>
      </div>
    `;
    }

    html += `
      <div style="display:flex; align-items:center; gap:6px; width:356px; margin-top:2px;">
        <label style="font-size:12px; white-space:nowrap; display:flex; align-items:center; gap:4px;" title="Select player to whisper moves to (saved until changed)">
          <i class="fas fa-user-secret"></i> Send To:
        </label>
        <select data-fchess-whisper style="flex:1; font-size:12px; height:26px; padding:0 4px;">
          ${userOptionsHTML}
        </select>
        <button type="button" data-fchess-action="flipBoard" style="flex:0 0 auto; font-size:12px; height:26px; cursor:pointer; padding:0 8px;" title="Flip Board Orientation">
          <i class="fas fa-retweet"></i> Flip (${state.flipped ? "Black" : "White"})
        </button>
      </div>
      <div style="display:flex; gap:6px; width:356px;">
        <button type="button" data-fchess-action="syncChat" style="flex:1; font-size:12px; cursor:pointer; padding:4px 6px;">
          <i class="fas fa-download"></i> Pull from Chat
        </button>
        <button type="button" data-fchess-action="postChat" style="flex:1; font-size:12px; cursor:pointer; padding:4px 6px;">
          <i class="fas fa-paper-plane"></i> ${activeWhisperId ? "Whisper Move" : "Send to Chat"}
        </button>
        <button type="button" data-fchess-action="copyFEN" style="flex:0 0 auto; font-size:12px; cursor:pointer; padding:4px 8px;" title="Copy FEN & PGN">
          <i class="fas fa-copy"></i> FEN
        </button>
        <button type="button" data-fchess-action="resetBoard" style="flex:0 0 auto; font-size:12px; cursor:pointer; padding:4px 8px;">
          <i class="fas fa-undo"></i> Reset
        </button>
      </div>
    </div>
  `;
    return html;
}

function buildChatCardHTML(state, senderName, recipientName = null) {
    // Chat card renders from the perspective of whoever just moved (or White if game start)
    const rowOrder = [0, 1, 2, 3, 4, 5, 6, 7];
    const colOrder = [0, 1, 2, 3, 4, 5, 6, 7];

    let miniGrid = `<div style="display:grid; grid-template-columns:repeat(8, 22px); grid-template-rows:repeat(8, 22px); border:1px solid #333; width:178px; margin:6px 0; box-sizing:border-box;">`;
    for (const r of rowOrder) {
        for (const c of colOrder) {
            const bg = (r + c) % 2 === 0 ? CONFIG.lightSquareColor : CONFIG.darkSquareColor;
            const p = state.board[r][c];
            const color = p ? (isWhite(p) ? "color:#fff; text-shadow:0 0 2px #000;" : "color:#111;") : "";
            const symbol = p ? PIECE_UNICODE[p] : "";
            miniGrid += `<div style="width:22px; height:22px; background-color:${bg}; display:flex; align-items:center; justify-content:center; font-size:15px; line-height:1; ${color}">${symbol}</div>`;
        }
    }
    miniGrid += `</div>`;

    const statusLine = state.status === "playing"
        ? `${state.turn === "w" ? "White" : "Black"}'s turn${state.statusMessage ? ` — <b>${state.statusMessage}</b>` : ""}`
        : `<b>${state.statusMessage}</b>`;

    const whisperBadge = recipientName
        ? ` <span style="font-size:11px; color:#7b1fa2;">(Whispered to ${escapeHTML(recipientName)})</span>`
        : "";

    const pgnLine = state.pgnMoves.length > 0
        ? `<div style="font-family:monospace; font-size:11px; margin-top:4px; word-break:break-word;">${formatPGNMovetext(state.pgnMoves)}</div>`
        : "";

    return `
    <div class="fchess-chat-card">
      <strong>♟️ Chess Move by ${escapeHTML(senderName)}</strong>${whisperBadge}
      <div>Move: <b>${state.lastMove || "Initial Position"}</b> (${statusLine})</div>
      ${miniGrid}
      <div style="font-family:monospace; font-size:10px; color:#555; word-break:break-all;">FEN: ${state.fen}</div>
      ${pgnLine}
      <small><i>Run the Chess macro and click "Pull from Chat" to continue.</i></small>
    </div>
  `;
}

/**
 * ============================================================================
 * MAIN APPLICATION LAUNCHER
 * ============================================================================
 */
async function openChessDialog() {
    const latestChat = findLatestChatState({
        flipped: gameState.flipped,
        whisperTo: gameState.whisperTo
    });

    if (latestChat && (latestChat.fen !== gameState.fen || latestChat.pgnMoves.length !== gameState.pgnMoves.length || latestChat.status !== gameState.status)) {
        const pull = await foundry.applications.api.DialogV2.confirm({
            window: { title: "Sync Chess Game?" },
            content: `<p>A chess position was found in chat (<b>${latestChat.lastMove || "Board State"}</b>). Load it into your game?</p>`,
            yes: { default: true }
        });
        if (pull) {
            gameState = latestChat;
            await saveUserState(gameState);
        }
    }

    const dialog = new foundry.applications.api.DialogV2({
        window: { title: CONFIG.windowTitle },
        position: { width: 400 },
        content: buildBoardHTML(gameState, selectedSquare, cachedLegalMoves),
        buttons: [{
            action: "close",
            label: "Close",
            default: true
        }]
    });

    function refreshBoard() {
        const container = dialog.element?.querySelector(".fchess-container");
        if (container && container.parentElement) {
            container.parentElement.innerHTML = buildBoardHTML(gameState, selectedSquare, cachedLegalMoves);
        }
    }

    dialog.addEventListener("render", () => {
        const el = dialog.element;
        if (!el || el.dataset.fchessBound) return;
        el.dataset.fchessBound = "true";

        // Persist whisper dropdown selection immediately on change
        el.addEventListener("change", async (event) => {
            const select = event.target.closest("[data-fchess-whisper]");
            if (!select) return;
            gameState.whisperTo = select.value || "";
            await saveUserState(gameState);
            refreshBoard();
        });

        el.addEventListener("click", async (event) => {
            // 1. Board Square Click
            const sq = event.target.closest(".fchess-sq");
            if (sq) {
                if (gameState.status !== "playing") {
                    ui.notifications.info(`${gameState.statusMessage} Click Reset to start a new game.`);
                    return;
                }

                const r = Number(sq.dataset.r);
                const c = Number(sq.dataset.c);
                const clickedPiece = gameState.board[r][c];

                if (!selectedSquare) {
                    if (!clickedPiece) return;
                    if (pieceColor(clickedPiece) !== gameState.turn) {
                        ui.notifications.warn(`It is currently ${gameState.turn === "w" ? "White" : "Black"}'s turn.`);
                        return;
                    }
                    selectedSquare = { r, c };
                    cachedLegalMoves = getLegalMovesForSquare(gameState, r, c);
                    refreshBoard();
                    return;
                }

                if (selectedSquare.r === r && selectedSquare.c === c) {
                    selectedSquare = null;
                    cachedLegalMoves = [];
                    refreshBoard();
                    return;
                }

                if (clickedPiece && isSameColor(gameState.board[selectedSquare.r][selectedSquare.c], clickedPiece)) {
                    selectedSquare = { r, c };
                    cachedLegalMoves = getLegalMovesForSquare(gameState, r, c);
                    refreshBoard();
                    return;
                }

                const chosenMove = cachedLegalMoves.find(m => m.r2 === r && m.c2 === c);
                if (chosenMove) {
                    let promoChoice = "q";
                    if (chosenMove.special === "promotion") {
                        promoChoice = await promptPromotionChoice(gameState.turn);
                        if (!promoChoice) return;
                    }

                    executeMove(gameState, chosenMove, promoChoice);
                    selectedSquare = null;
                    cachedLegalMoves = [];
                    await saveUserState(gameState);
                    refreshBoard();
                } else {
                    ui.notifications.warn("Illegal move.");
                }
                return;
            }

            // 2. Action Button Click
            const btn = event.target.closest("[data-fchess-action]");
            if (!btn) return;
            const action = btn.dataset.fchessAction;

            if (action === "flipBoard") {
                gameState.flipped = !gameState.flipped;
                await saveUserState(gameState);
                refreshBoard();
            } else if (action === "claim3x") {
                if (gameState.status === "playing" && gameState.repetitionCount >= 3) {
                    gameState.status = "draw";
                    gameState.statusMessage = `Draw Claimed (Threefold Repetition)!`;
                    gameState.lastMove = `${gameState.lastMove} (½-½ 3x repetition)`;
                    selectedSquare = null;
                    cachedLegalMoves = [];
                    await saveUserState(gameState);
                    refreshBoard();
                    ui.notifications.info("Threefold repetition draw claimed!");
                }
            } else if (action === "claim50") {
                if (gameState.status === "playing" && gameState.halfMoveClock >= 100) {
                    gameState.status = "draw";
                    gameState.statusMessage = `Draw Claimed (50-Move Rule)!`;
                    gameState.lastMove = `${gameState.lastMove} (½-½ 50-move claim)`;
                    selectedSquare = null;
                    cachedLegalMoves = [];
                    await saveUserState(gameState);
                    refreshBoard();
                    ui.notifications.info("50-move rule draw claimed!");
                }
            } else if (action === "postChat") {
                const targetUser = gameState.whisperTo ? game.users.get(gameState.whisperTo) : null;
                const messageData = {
                    user: game.user.id,
                    speaker: { alias: game.user.name },
                    content: buildChatCardHTML(gameState, game.user.name, targetUser?.name || null),
                    flags: {
                        [CONFIG.flagScope]: {
                            [CONFIG.flagKey]: serializeForChatFlag(gameState)
                        }
                    }
                };

                if (targetUser) {
                    // Whisper to target player (Foundry automatically includes the sender in whisper visibility)
                    messageData.whisper = [targetUser.id];
                }

                await ChatMessage.create(messageData);
                ui.notifications.info(targetUser ? `Chess move whispered to ${targetUser.name}!` : "Chess move sent to public chat!");
            } else if (action === "syncChat") {
                const latest = findLatestChatState({
                    flipped: gameState.flipped,
                    whisperTo: gameState.whisperTo
                });
                if (!latest) {
                    ui.notifications.warn("No chess board state found in recent chat messages.");
                    return;
                }
                gameState = latest;
                selectedSquare = null;
                cachedLegalMoves = [];
                await saveUserState(gameState);
                refreshBoard();
                ui.notifications.info("Loaded latest board state from chat.");
            } else if (action === "copyFEN") {
                const exportText = `FEN: ${gameState.fen}\nPGN: ${formatPGNMovetext(gameState.pgnMoves)}`;
                game.clipboard.copyPlainText(exportText);
                ui.notifications.info("Copied FEN and PGN movetext to clipboard!");
            } else if (action === "resetBoard") {
                const prefs = { flipped: gameState.flipped, whisperTo: gameState.whisperTo };
                gameState = { ...getDefaultState(), ...prefs };
                selectedSquare = null;
                cachedLegalMoves = [];
                await saveUserState(gameState);
                refreshBoard();
                ui.notifications.info("Board reset to starting position.");
            }
        });
    });

    dialog.render(true);
}

openChessDialog();