// Puzzle checker (runs before every build): proves each puzzle has at least one solution and
// reports how many, so a typo in a puzzle can never ship an unsolvable stand.
import { solveFast, validate } from '../src/puzzles/engine.js';
import { STAND1 } from '../src/puzzles/stand1.js';
import { STAND2 } from '../src/puzzles/stand2.js';
import { STAND3 } from '../src/puzzles/stand3.js';
import { STAND4 } from '../src/puzzles/stand4.js';
import { STAND5 } from '../src/puzzles/stand5.js';
import { GENTLE1 } from '../src/puzzles/gentle1.js';
import { GENTLE2 } from '../src/puzzles/gentle2.js';
import { GENTLE3 } from '../src/puzzles/gentle3.js';
import { GENTLE4 } from '../src/puzzles/gentle4.js';
import { GENTLE5 } from '../src/puzzles/gentle5.js';

const STANDS = { 'Stand 1': STAND1, 'Stand 2': STAND2, 'Stand 3': STAND3, 'Stand 4': STAND4, 'Stand 5': STAND5,
  'Gentle 1': GENTLE1, 'Gentle 2': GENTLE2, 'Gentle 3': GENTLE3, 'Gentle 4': GENTLE4, 'Gentle 5': GENTLE5 };
let failed = false;
for (const [name, puzzles] of Object.entries(STANDS)) {
  for (const p of puzzles) {
    const t = Date.now();
    const { count, first } = solveFast(structuredClone(p), 20);
    const ok = count > 0 && validate(structuredClone(p), first).ok;   // both checkers must agree
    if (!ok) failed = true;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${p.id} ${p.name.padEnd(14)} ${p.w}x${p.h}  ${count >= 20 ? '20+' : count} solution(s)  ${Date.now() - t} ms`);
  }
}
process.exit(failed ? 1 : 0);
