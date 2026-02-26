const DIFFICULTIES = {
  beginner:     { rows: 9,  cols: 9,  mines: 10 },
  intermediate: { rows: 16, cols: 16, mines: 40 },
  expert:       { rows: 16, cols: 30, mines: 99 },
};

let rows, cols, totalMines;
let board;       // 2D array of { mine, revealed, flagged, neighborCount }
let gameState;   // 'waiting' | 'playing' | 'won' | 'lost'
let flagCount;
let revealedCount;
let timerValue;
let timerInterval;

const boardEl     = document.getElementById('board');
const counterEl   = document.getElementById('mine-counter');
const timerEl     = document.getElementById('timer');
const newGameBtn  = document.getElementById('new-game');
const diffSelect  = document.getElementById('difficulty');

// --- Helpers ---

function getNeighbors(r, c) {
  const neighbors = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        neighbors.push([nr, nc]);
      }
    }
  }
  return neighbors;
}

function pad3(n) {
  if (n < 0) return '-' + String(Math.abs(n)).padStart(2, '0');
  return String(Math.min(n, 999)).padStart(3, '0');
}

// --- Game Setup ---

function createGame(difficulty) {
  stopTimer();
  const preset = DIFFICULTIES[difficulty];
  rows = preset.rows;
  cols = preset.cols;
  totalMines = preset.mines;

  board = [];
  for (let r = 0; r < rows; r++) {
    board[r] = [];
    for (let c = 0; c < cols; c++) {
      board[r][c] = { mine: false, revealed: false, flagged: false, neighborCount: 0 };
    }
  }

  gameState = 'waiting';
  flagCount = 0;
  revealedCount = 0;
  timerValue = 0;

  newGameBtn.textContent = '🙂';
  updateCounter();
  timerEl.textContent = '000';
  render();
}

function placeMines(safeRow, safeCol) {
  // Build set of excluded positions (safe cell + its neighbors)
  const excluded = new Set();
  excluded.add(safeRow * cols + safeCol);
  for (const [nr, nc] of getNeighbors(safeRow, safeCol)) {
    excluded.add(nr * cols + nc);
  }

  // Collect eligible positions
  const eligible = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!excluded.has(r * cols + c)) {
        eligible.push([r, c]);
      }
    }
  }

  // Try layouts until we find one solvable by pure logic
  for (let attempt = 0; attempt < 1000; attempt++) {
    // Reset board
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        board[r][c].mine = false;
        board[r][c].neighborCount = 0;
      }
    }

    // Fisher-Yates shuffle, pick first totalMines
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
    }

    for (let i = 0; i < totalMines; i++) {
      const [r, c] = eligible[i];
      board[r][c].mine = true;
    }

    // Compute neighbor counts
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (board[r][c].mine) continue;
        let count = 0;
        for (const [nr, nc] of getNeighbors(r, c)) {
          if (board[nr][nc].mine) count++;
        }
        board[r][c].neighborCount = count;
      }
    }

    if (isBoardSolvable(safeRow, safeCol)) return;
  }
  // Last layout is used if no solvable one found (very rare)
}

// --- Solvability Solver ---

function isBoardSolvable(safeRow, safeCol) {
  // Build simulation state from current board
  const sim = [];
  for (let r = 0; r < rows; r++) {
    sim[r] = [];
    for (let c = 0; c < cols; c++) {
      sim[r][c] = {
        mine: board[r][c].mine,
        revealed: false,
        flagged: false,
        neighborCount: board[r][c].neighborCount,
      };
    }
  }

  let simRevealed = 0;
  const target = rows * cols - totalMines;

  // Simulate first click + flood fill
  function simReveal(r, c) {
    if (sim[r][c].revealed || sim[r][c].flagged) return;
    sim[r][c].revealed = true;
    simRevealed++;
    if (sim[r][c].neighborCount === 0 && !sim[r][c].mine) {
      const queue = [[r, c]];
      while (queue.length > 0) {
        const [qr, qc] = queue.shift();
        for (const [nr, nc] of getNeighbors(qr, qc)) {
          if (sim[nr][nc].revealed || sim[nr][nc].mine) continue;
          sim[nr][nc].revealed = true;
          simRevealed++;
          if (sim[nr][nc].neighborCount === 0) queue.push([nr, nc]);
        }
      }
    }
  }

  simReveal(safeRow, safeCol);
  if (simRevealed === target) return true;

  // Iterative constraint-based solving
  let changed = true;
  while (changed) {
    changed = false;

    // Pass 1: basic single-cell deductions
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!sim[r][c].revealed || sim[r][c].neighborCount === 0) continue;
        const neighbors = getNeighbors(r, c);
        let flagged = 0;
        const unrevealed = [];
        for (const [nr, nc] of neighbors) {
          if (sim[nr][nc].flagged) flagged++;
          else if (!sim[nr][nc].revealed) unrevealed.push([nr, nc]);
        }
        if (unrevealed.length === 0) continue;

        const remaining = sim[r][c].neighborCount - flagged;

        // All unrevealed neighbors must be mines
        if (remaining === unrevealed.length) {
          for (const [nr, nc] of unrevealed) {
            if (!sim[nr][nc].flagged) {
              sim[nr][nc].flagged = true;
              changed = true;
            }
          }
        }

        // All mines accounted for — reveal remaining neighbors
        if (remaining === 0) {
          for (const [nr, nc] of unrevealed) {
            if (!sim[nr][nc].revealed) {
              simReveal(nr, nc);
              changed = true;
            }
          }
        }
      }
    }

    if (simRevealed === target) return true;
    if (changed) continue;

    // Pass 2: constraint set subtraction
    // Build constraints: { cells: Set<index>, count: remaining mines }
    const constraints = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!sim[r][c].revealed || sim[r][c].neighborCount === 0) continue;
        const neighbors = getNeighbors(r, c);
        let flagged = 0;
        const cells = new Set();
        for (const [nr, nc] of neighbors) {
          if (sim[nr][nc].flagged) flagged++;
          else if (!sim[nr][nc].revealed) cells.add(nr * cols + nc);
        }
        if (cells.size === 0) continue;
        constraints.push({ cells, count: sim[r][c].neighborCount - flagged });
      }
    }

    // Pairwise subset check: if A ⊂ B, derive constraint on B \ A
    for (let i = 0; i < constraints.length; i++) {
      for (let j = 0; j < constraints.length; j++) {
        if (i === j) continue;
        const a = constraints[i], b = constraints[j];
        if (a.cells.size >= b.cells.size) continue;

        // Check a ⊂ b
        let isSubset = true;
        for (const cell of a.cells) {
          if (!b.cells.has(cell)) { isSubset = false; break; }
        }
        if (!isSubset) continue;

        const diffCells = [];
        for (const cell of b.cells) {
          if (!a.cells.has(cell)) diffCells.push(cell);
        }
        const diffCount = b.count - a.count;
        if (diffCells.length === 0) continue;

        // All diff cells are mines
        if (diffCount === diffCells.length) {
          for (const cell of diffCells) {
            const cr = Math.floor(cell / cols), cc = cell % cols;
            if (!sim[cr][cc].flagged) {
              sim[cr][cc].flagged = true;
              changed = true;
            }
          }
        }

        // No mines in diff — all safe
        if (diffCount === 0) {
          for (const cell of diffCells) {
            const cr = Math.floor(cell / cols), cc = cell % cols;
            if (!sim[cr][cc].revealed) {
              simReveal(cr, cc);
              changed = true;
            }
          }
        }
      }
    }

    if (simRevealed === target) return true;
  }

  return false;
}

// --- Timer ---

function startTimer() {
  timerInterval = setInterval(() => {
    timerValue++;
    if (timerValue > 999) timerValue = 999;
    timerEl.textContent = pad3(timerValue);
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

// --- Rendering ---

function render() {
  boardEl.style.gridTemplateColumns = `repeat(${cols}, 30px)`;
  boardEl.innerHTML = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const div = document.createElement('div');
      div.className = 'cell';
      div.dataset.row = r;
      div.dataset.col = c;
      applyCellState(div, r, c);
      boardEl.appendChild(div);
    }
  }
}

function renderCell(r, c) {
  const div = boardEl.children[r * cols + c];
  if (!div) return;
  div.className = 'cell';
  div.textContent = '';
  applyCellState(div, r, c);
}

function applyCellState(div, r, c) {
  const cell = board[r][c];

  if (cell.revealed) {
    div.classList.add('revealed');
    if (cell.mine) {
      if (cell.exploded) {
        div.classList.remove('revealed');
        div.classList.add('exploded');
      } else {
        div.classList.add('mine');
      }
      div.textContent = '💣';
    } else if (cell.neighborCount > 0) {
      div.classList.add('n' + cell.neighborCount);
      div.textContent = cell.neighborCount;
    }
  } else if (cell.flagged) {
    if (gameState === 'lost' && !cell.mine) {
      div.classList.add('wrong-flag');
      div.textContent = '🚩';
    } else {
      div.classList.add('flagged');
      div.textContent = '🚩';
    }
  }
}

function updateCounter() {
  counterEl.textContent = pad3(totalMines - flagCount);
}

// --- Game Actions ---

function revealCell(r, c) {
  const cell = board[r][c];
  if (cell.revealed || cell.flagged) return;
  if (gameState === 'won' || gameState === 'lost') return;

  // First click: place mines and start timer
  if (gameState === 'waiting') {
    placeMines(r, c);
    gameState = 'playing';
    startTimer();
  }

  cell.revealed = true;
  revealedCount++;

  if (cell.mine) {
    cell.exploded = true;
    gameOver();
    return;
  }

  if (cell.neighborCount === 0) {
    floodFill(r, c);
  }

  renderCell(r, c);
  checkWin();
}

function floodFill(startR, startC) {
  const queue = [[startR, startC]];

  while (queue.length > 0) {
    const [r, c] = queue.shift();
    for (const [nr, nc] of getNeighbors(r, c)) {
      const neighbor = board[nr][nc];
      if (neighbor.revealed || neighbor.flagged || neighbor.mine) continue;
      neighbor.revealed = true;
      revealedCount++;
      renderCell(nr, nc);
      if (neighbor.neighborCount === 0) {
        queue.push([nr, nc]);
      }
    }
  }
}

function toggleFlag(r, c) {
  if (gameState === 'won' || gameState === 'lost') return;
  const cell = board[r][c];
  if (cell.revealed) return;

  cell.flagged = !cell.flagged;
  flagCount += cell.flagged ? 1 : -1;
  updateCounter();
  renderCell(r, c);
}

function chord(r, c) {
  if (gameState !== 'playing') return;
  const cell = board[r][c];
  if (!cell.revealed || cell.neighborCount === 0) return;

  // Count adjacent flags
  let adjFlags = 0;
  for (const [nr, nc] of getNeighbors(r, c)) {
    if (board[nr][nc].flagged) adjFlags++;
  }

  if (adjFlags !== cell.neighborCount) return;

  // Reveal all unflagged unrevealed neighbors
  for (const [nr, nc] of getNeighbors(r, c)) {
    const neighbor = board[nr][nc];
    if (!neighbor.revealed && !neighbor.flagged) {
      revealCell(nr, nc);
      if (gameState === 'lost') return; // stop if we hit a mine
    }
  }
}

function checkWin() {
  if (revealedCount === rows * cols - totalMines) {
    gameState = 'won';
    stopTimer();
    newGameBtn.textContent = '😎';

    // Auto-flag remaining mines
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (board[r][c].mine && !board[r][c].flagged) {
          board[r][c].flagged = true;
          flagCount++;
          renderCell(r, c);
        }
      }
    }
    updateCounter();
  }
}

function gameOver() {
  gameState = 'lost';
  stopTimer();
  newGameBtn.textContent = '😵';

  // Reveal all mines and mark wrong flags
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = board[r][c];
      if (cell.mine && !cell.revealed) {
        cell.revealed = true;
      }
      renderCell(r, c);
    }
  }
}

// --- Event Handling ---

boardEl.addEventListener('click', (e) => {
  const div = e.target.closest('.cell');
  if (!div) return;
  const r = parseInt(div.dataset.row);
  const c = parseInt(div.dataset.col);
  revealCell(r, c);
});

boardEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const div = e.target.closest('.cell');
  if (!div) return;
  const r = parseInt(div.dataset.row);
  const c = parseInt(div.dataset.col);
  toggleFlag(r, c);
});

boardEl.addEventListener('dblclick', (e) => {
  const div = e.target.closest('.cell');
  if (!div) return;
  const r = parseInt(div.dataset.row);
  const c = parseInt(div.dataset.col);
  chord(r, c);
});

newGameBtn.addEventListener('click', () => {
  createGame(diffSelect.value);
});

diffSelect.addEventListener('change', () => {
  createGame(diffSelect.value);
});

// --- Init ---

document.addEventListener('DOMContentLoaded', () => {
  createGame('beginner');
});
