# Minesweeper

A classic Minesweeper game built with vanilla HTML, CSS, and JavaScript. Every generated board is guaranteed to be solvable without guessing.

**[Play it here](https://ss73.github.io/minesweeper/)**

## How to Play

- **Left-click** to reveal a cell
- **Right-click** to place/remove a flag
- **Double-click** a numbered cell to chord (reveal all unflagged neighbors when the correct number of flags are placed)

## Difficulties

| Level        | Grid  | Mines |
|--------------|-------|-------|
| Beginner     | 9x9   | 10    |
| Intermediate | 16x16 | 40    |
| Expert       | 16x30 | 99    |

## No-Guess Guarantee

When you make your first click, the mine placement algorithm generates a layout and verifies it is solvable through pure logic using a three-pass solver:

1. **Flood-fill** from the clicked cell
2. **Single-cell deduction** — flag mines or reveal safe cells when a number's constraints are fully determined
3. **Constraint-set subtraction** — compare overlapping constraints to deduce cells that neither pass alone can resolve

If the layout isn't solvable, a new one is generated (up to 1000 attempts).

## Tests

```bash
node test.js
```

Zero dependencies. Tests cover `getNeighbors` boundary cases, each solver pass in isolation, an unsolvable-board check, an empty-board edge case, and an integration test that verifies `placeMines` produces solvable boards across all difficulties.

## Project Structure

```
index.html   — game markup
style.css    — classic Minesweeper styling
game.js      — all game logic, rendering, and solver
test.js      — automated solver tests (Node.js)
```
