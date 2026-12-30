import assert from 'node:assert/strict';
import test from 'node:test';
import { ComputerPlayer } from '../dist/game/computer-player.js';
import { GoGame, Stone } from '../dist/game/go-game.js';

const player = new ComputerPlayer('http://katago.test');

function createPosition(difficulty = 'custom') {
  const game = new GoGame('test', 9, difficulty, 42);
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

test('CPU presets use increasing visit budgets and bounded search times', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ moveInfos: [{ moveCoord: 'D4' }] }),
  );
  for (const level of ['beginner', 'easy', 'medium', 'hard', 'master']) {
    await player.chooseMove(createPosition(level));
  }
  const budgets = request.mock.calls.map(({ arguments: [, options] }) => {
    const { maxVisits, overrideSettings } = JSON.parse(options.body);
    return [maxVisits, overrideSettings.maxTime];
  });
  assert.deepEqual(budgets, [[2, 2], [4, 2], [8, 3], [16, 5], [32, 9]]);
});

test('beginner samples legal human moves beyond the top three and excludes pass', async (t) => {
  const humanPolicy = Array(82).fill(0);
  humanPolicy[20] = 0.4; // C7 is occupied.
  humanPolicy[0] = 0.05;
  humanPolicy[80] = 0.15;
  humanPolicy[81] = 0.4; // Pass.
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      moveInfos: ['C4', 'C6', 'G4'].map(moveCoord => ({ moveCoord })),
      humanPolicy,
    }),
  );
  const random = t.mock.method(Math, 'random', () => 0.3);
  const choice = await player.chooseMove(createPosition('beginner'));
  assert.deepEqual(choice, { engine: 'katago', move: { kind: 'move', position: { x: 8, y: 8 } } });
  const body = JSON.parse(request.mock.calls[0].arguments[1].body);
  assert.equal(body.includePolicy, true);
  assert.equal(body.overrideSettings.humanSLProfile, 'rank_20k');
  assert.equal(body.overrideSettings.ignorePreRootHistory, false);
  random.mock.mockImplementation(() => 0.1);
  assert.deepEqual((await player.chooseMove(createPosition('beginner'))).move.position, { x: 0, y: 0 });
});

test('beginner will not pass from a secondary suggestion but respects a top pass', async (t) => {
  const moveInfos = [{ moveCoord: 'D6' }, { moveCoord: 'D4' }, { moveCoord: 'pass' }];
  const humanPolicy = Array(82).fill(0);
  humanPolicy[81] = 1;
  t.mock.method(Math, 'random', () => 0.99);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ moveInfos, humanPolicy }));
  const game = new GoGame('early-pass', 9, 'beginner');
  game.play(Stone.Black, { kind: 'pass' });
  assert.deepEqual((await player.chooseMove(game)).move, { kind: 'move', position: { x: 3, y: 3 } });
  moveInfos.reverse();
  humanPolicy[0] = 1;
  assert.deepEqual(await player.chooseMove(game), { engine: 'katago', move: { kind: 'pass' } });
});

test('a server without Human SL can serve beginner policy within the same deadline', async (t) => {
  const policy = Array(82).fill(0);
  policy[1] = 1;
  const request = t.mock.method(globalThis, 'fetch', async (_, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.includePolicy, true);
    if (body.overrideSettings.humanSLProfile) {
      return Response.json({ field: 'overrideSettings' }, { status: 400 });
    }
    return Response.json({ moveInfos: [{ moveCoord: 'C4' }], policy });
  });
  assert.deepEqual(await player.chooseMove(createPosition('beginner')), {
    engine: 'katago', move: { kind: 'move', position: { x: 1, y: 0 } },
  });
  const [profiled, standard] = request.mock.calls;
  assert.equal(request.mock.callCount(), 2);
  assert.equal(profiled.arguments[1].signal, standard.arguments[1].signal);
});

test('beginner skips malformed policy weights and unranked terminal alternatives', async (t) => {
  const humanPolicy = Array(82).fill(-1);
  humanPolicy[0] = '1';
  humanPolicy[1] = 2;
  humanPolicy[20] = 1;
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    humanPolicy,
    moveInfos: [{ moveCoord: 'C7' }, { moveCoord: 'pass' }, { moveCoord: 'resign' }, { moveCoord: 'D6' }],
  }));
  assert.deepEqual(await player.chooseMove(createPosition('beginner')), {
    engine: 'katago', move: { kind: 'move', position: { x: 3, y: 3 } },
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
