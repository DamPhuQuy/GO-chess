import assert from 'node:assert/strict';
import test from 'node:test';
import { ComputerPlayer } from '../dist/game/computer-player.js';
import { GoGame, Stone } from '../dist/game/go-game.js';

const player = new ComputerPlayer('http://katago.test');

function createPosition() {
  const game = new GoGame('test', 9, 'custom', 42);
  game.play(Stone.Black, { kind: 'move', position: { x: 2, y: 2 } });
  return game;
}

test('KataGo receives the history and budget and returns the first legal move', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ moveInfos: [{ moveCoord: 'C7' }, { moveCoord: 'J2' }] }),
  );
  const choice = await player.chooseMove(createPosition());
  assert.deepEqual(choice, {
    engine: 'katago',
    move: { kind: 'move', position: { x: 8, y: 7 } },
  });
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, 'http://katago.test/api/v1/analysis');
  assert.equal(options.method, 'POST');
  assert.deepEqual(JSON.parse(options.body), {
    moves: [['B', 'C7']],
    boardXSize: 9,
    boardYSize: 9,
    komi: 7.5,
    rules: 'chinese',
    maxVisits: 42,
    overrideSettings: { maxTime: 10 },
  });
});

test('explicit pass and resignation count as engine moves', async (t) => {
  const request = t.mock.method(globalThis, 'fetch');
  for (const kind of ['pass', 'resign']) {
    request.mock.mockImplementation(async () => Response.json({ moveInfos: [{ moveCoord: kind }] }));
    assert.deepEqual(await player.chooseMove(createPosition()), { engine: 'katago', move: { kind } });
  }
});

test('invalid responses and service failures produce a legal local move', async (t) => {
  const request = t.mock.method(globalThis, 'fetch');
  t.mock.method(console, 'warn', () => {});
  for (const response of [
    new Response(null, { status: 503 }),
    new Response('invalid JSON'),
    Response.json({ moveInfos: [] }),
    Response.json({ moveInfos: [null, {}, { moveCoord: 'D4extra' }, { moveCoord: 'C7' }] }),
  ]) {
    request.mock.mockImplementation(async () => response);
    const game = createPosition();
    const { engine, move } = await player.chooseMove(game);
    assert.equal(engine, 'fallback');
    assert.equal(move.kind, 'move');
    game.play(Stone.White, move);
  }
});

test('the request timeout still applies while reading the response body', async (t) => {
  const controller = new AbortController();
  const timeout = t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  t.mock.method(console, 'warn', () => {});
  const request = t.mock.method(globalThis, 'fetch', async (_, { signal }) => ({
    ok: true,
    async json() {
      controller.abort();
      signal.throwIfAborted();
      return { moveInfos: [{ moveCoord: 'pass' }] };
    },
  }));
  const choice = await player.chooseMove(createPosition());
  assert.deepEqual(timeout.mock.calls[0].arguments, [12000]);
  assert.equal(request.mock.calls[0].arguments[1].signal, controller.signal);
  assert.equal(choice.engine, 'fallback');
  assert.equal(choice.move.kind, 'move');
});
