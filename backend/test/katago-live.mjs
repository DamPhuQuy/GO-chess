import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import test from 'node:test';
import { ComputerPlayer } from '../dist/game/computer-player.js';
import { GoGame, Stone, gtpCoordToPosition, positionToGtpCoord } from '../dist/game/go-game.js';

const positions = {
  9: ['E5', 'D5 D4 E5 E4 H8 C5 G7 D6 C8 E6 J2', 'C3 G7 C7 G3 E5 E3 pass'],
  19: ['D4', 'Q16 Q15 Q14 P15 R15 D4 P16 D16 P14', 'D16 Q4 D4 Q16 R14 P17 R5 Q5 Q6 P6 R6 Q7 R7'],
};

assert.ok(process.env.KATAGO_API_URL, 'Set KATAGO_API_URL to the local KataGo server');
const server = new URL(process.env.KATAGO_API_URL);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(server.hostname));
assert.ok(['http:', 'https:'].includes(server.protocol));
const player = new ComputerPlayer(server.origin);
const turn = new AsyncLocalStorage();

async function measure(difficulty, size, history) {
  const game = new GoGame(history, size, difficulty);
  for (const [index, coord] of history.split(' ').entries()) {
    const move = coord === 'pass'
      ? { kind: 'pass' }
      : { kind: 'move', position: gtpCoordToPosition(coord, size) };
    game.play(index % 2 === 0 ? Stone.Black : Stone.White, move);
  }

  const sample = {};
  const startMs = performance.now();
  const { engine, move } = await turn.run(sample, () => player.chooseMove(game));
  const elapsedMs = Math.round(performance.now() - startMs);
  assert.equal(engine, 'katago', `${difficulty} ${size}×${size} ${history} after ${elapsedMs} ms`);
  game.play(Stone.White, move);
  const { rootInfo: { visits }, humanPolicy } = await sample.response.json();
  assert.ok(Number.isInteger(visits) && visits > 0);
  if (difficulty === 'beginner') {
    assert.equal(humanPolicy?.length, size * size + 1, 'Human SL model must be loaded');
    assert.ok(humanPolicy.slice(0, -1).some(weight => weight > 0));
    if (history.endsWith('pass')) assert.equal(move.kind, 'move', 'Premature second pass');
  }
  const reply = move.kind === 'move' ? positionToGtpCoord(move.position, size) : move.kind;
  console.log(difficulty, size, history, '→', reply, visits, 'visits', elapsedMs, 'ms');
  return visits;
}

test.beforeEach((t) => {
  const request = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const response = await request(url, { ...options, redirect: 'error' });
    if (response.ok) turn.getStore().response = response.clone();
    return response;
  });
});

for (const size of [9, 19]) {
  test(`median KataGo visits increase with each preset on ${size}×${size}`, async () => {
    const medians = [];
    for (const difficulty of ['beginner', 'easy', 'medium', 'hard', 'master']) {
      const visits = [];
      for (const history of positions[size]) visits.push(await measure(difficulty, size, history));
      visits.sort((a, b) => a - b);
      medians.push(visits[Math.floor(visits.length / 2)]);
    }
    console.log(size, 'median visits', medians);
    assert.ok(medians.every((count, i) => i === 0 || count > medians[i - 1]));
  });
}

test('two simultaneous master turns both use KataGo', async () => {
  await Promise.all([measure('master', 9, 'C3'), measure('master', 19, 'C4')]);
});
