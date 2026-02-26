'use strict';

const vm = require('vm');
const fs = require('fs');

// --- Minimal DOM mocks ---

function makeElement(tag) {
  return {
    tagName: tag,
    className: '',
    textContent: '',
    dataset: {},
    style: {},
    innerHTML: '',
    children: [],
    classList: {
      _classes: new Set(),
      add(c) { this._classes.add(c); },
      remove(c) { this._classes.delete(c); },
    },
    appendChild(child) { this.children.push(child); return child; },
    closest() { return null; },
    addEventListener() {},
  };
}

function buildSandbox() {
  const elements = {
    board: makeElement('div'),
    'mine-counter': makeElement('span'),
    timer: makeElement('span'),
    'new-game': makeElement('button'),
    difficulty: Object.assign(makeElement('select'), { value: 'beginner' }),
  };

  const sandbox = {
    document: {
      getElementById(id) { return elements[id] || makeElement('div'); },
      createElement() { return makeElement('div'); },
      addEventListener(event, fn) {
        if (event === 'DOMContentLoaded') fn();
      },
    },
    console,
    Math,
    Set,
    String,
    parseInt,
    setInterval() { return 1; },
    clearInterval() {},
  };

  return sandbox;
}

// --- Load game.js into sandbox and return accessors ---

function loadGame() {
  const src = fs.readFileSync(__dirname + '/game.js', 'utf8');

  // Wrap in IIFE that exposes setters and the functions we need
  const wrapped = `
    ${src}

    // Expose setters for let-scoped globals
    function __setDimensions(r, c, m) { rows = r; cols = c; totalMines = m; }
    function __setBoard(b) { board = b; }
    function __getBoard() { return board; }
  `;

  const sandbox = buildSandbox();
  vm.createContext(sandbox);
  vm.runInContext(wrapped, sandbox);

  return {
    getNeighbors: sandbox.getNeighbors,
    isBoardSolvable: sandbox.isBoardSolvable,
    placeMines: sandbox.placeMines,
    createGame: sandbox.createGame,
    __setDimensions: sandbox.__setDimensions,
    __setBoard: sandbox.__setBoard,
    __getBoard: sandbox.__getBoard,
  };
}

// --- Board builder helper ---

function buildBoard(rows, cols, minePositions, game) {
  const mineSet = new Set(minePositions.map(([r, c]) => r * cols + c));

  const board = [];
  for (let r = 0; r < rows; r++) {
    board[r] = [];
    for (let c = 0; c < cols; c++) {
      board[r][c] = {
        mine: mineSet.has(r * cols + c),
        revealed: false,
        flagged: false,
        neighborCount: 0,
      };
    }
  }

  // Compute neighbor counts
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].mine) continue;
      let count = 0;
      for (const [nr, nc] of game.getNeighbors(r, c)) {
        if (board[nr][nc].mine) count++;
      }
      board[r][c].neighborCount = count;
    }
  }

  return board;
}

// --- Test runner ---

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  PASS: ${message}`);
  } else {
    failed++;
    console.log(`  FAIL: ${message}`);
  }
}

// --- Tests ---

console.log('\n=== Minesweeper Solver Tests ===\n');

// Test 1: getNeighbors boundary correctness
(function testGetNeighbors() {
  console.log('Test 1: getNeighbors boundary correctness');
  const game = loadGame();
  game.__setDimensions(3, 3, 0);

  const corner = game.getNeighbors(0, 0);
  assert(corner.length === 3, 'Corner (0,0) on 3x3 has 3 neighbors');

  const edge = game.getNeighbors(0, 1);
  assert(edge.length === 5, 'Edge (0,1) on 3x3 has 5 neighbors');

  const center = game.getNeighbors(1, 1);
  assert(center.length === 8, 'Center (1,1) on 3x3 has 8 neighbors');
})();

// Test 2: Solvable by flood-fill alone
(function testFloodFillOnly() {
  console.log('\nTest 2: Solvable by flood-fill alone');
  const game = loadGame();
  game.__setDimensions(3, 3, 1);
  const board = buildBoard(3, 3, [[0, 0]], game);
  game.__setBoard(board);

  const result = game.isBoardSolvable(2, 2);
  assert(result === true, '3x3, 1 mine at (0,0), click (2,2) → solvable');
})();

// Test 3: Solvable by basic single-cell deduction
(function testBasicDeduction() {
  console.log('\nTest 3: Solvable by basic single-cell deduction');
  const game = loadGame();
  game.__setDimensions(3, 3, 2);
  const board = buildBoard(3, 3, [[2, 0], [2, 1]], game);
  game.__setBoard(board);

  const result = game.isBoardSolvable(0, 0);
  assert(result === true, '3x3, 2 mines at (2,0)/(2,1), click (0,0) → solvable');
})();

// Test 4: Solvable requiring constraint-set subtraction
(function testConstraintSubtraction() {
  console.log('\nTest 4: Solvable requiring constraint-set subtraction');
  const game = loadGame();
  game.__setDimensions(4, 4, 2);
  const board = buildBoard(4, 4, [[1, 0], [2, 0]], game);
  game.__setBoard(board);

  const result = game.isBoardSolvable(0, 3);
  assert(result === true, '4x4, 2 mines at (1,0)/(2,0), click (0,3) → solvable');
})();

// Test 5: Unsolvable board (requires guessing)
(function testUnsolvable() {
  console.log('\nTest 5: Unsolvable board (requires guessing)');
  const game = loadGame();
  game.__setDimensions(3, 3, 2);
  const board = buildBoard(3, 3, [[0, 2], [2, 0]], game);
  game.__setBoard(board);

  const result = game.isBoardSolvable(0, 0);
  assert(result === false, '3x3, 2 mines at (0,2)/(2,0), click (0,0) → unsolvable');
})();

// Test 6: placeMines integration — always produces solvable boards
(function testPlaceMinesIntegration() {
  console.log('\nTest 6: placeMines always produces solvable boards');
  const difficulties = ['beginner', 'intermediate', 'expert'];
  const iterations = 50;

  for (const diff of difficulties) {
    let allSolvable = true;
    for (let i = 0; i < iterations; i++) {
      const game = loadGame();
      // createGame already ran for 'beginner' on DOMContentLoaded;
      // re-run for the target difficulty
      game.createGame(diff);
      // Pick a safe cell near center
      const board = game.__getBoard();
      const r = Math.floor(board.length / 2);
      const c = Math.floor(board[0].length / 2);
      game.placeMines(r, c);
      if (!game.isBoardSolvable(r, c)) {
        allSolvable = false;
        break;
      }
    }
    assert(allSolvable, `${diff}: all ${iterations} boards solvable`);
  }
})();

// Test 7: Empty board edge case
(function testEmptyBoard() {
  console.log('\nTest 7: Empty board (0 mines)');
  const game = loadGame();
  game.__setDimensions(3, 3, 0);
  const board = buildBoard(3, 3, [], game);
  game.__setBoard(board);

  const result = game.isBoardSolvable(0, 0);
  assert(result === true, '3x3, 0 mines, click (0,0) → solvable');
})();

// --- Summary ---

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
process.exit(failed > 0 ? 1 : 0);
