import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { GoGame, Stone, gtpCoordToPosition, positionToGtpCoord } from '../dist/game/go-game.js';

const directory = await mkdtemp(join(tmpdir(), 'goban-api-'));
let server;
let origin;

async function startServer() {
  server = spawn(process.execPath, [join(import.meta.dirname, '../dist/main.js')], {
    cwd: directory,
    env: {
      HOST: '127.0.0.1', PORT: '0', DATABASE_PATH: 'test.sqlite',
      KATAGO_API_URL: 'http://127.0.0.1:1',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  for await (const line of createInterface({ input: server.stdout })) {
    const address = line.match(/NestJS backend listening at (http:\/\/127\.0\.0\.1:\d+)/);
    if (address) {
      origin = address[1];
      return;
    }
  }
  throw new Error('Backend exited before listening');
}

async function stopServer() {
  if (server.kill()) await once(server, 'close');
}

before(startServer, { timeout: 10_000 });
after(async () => {
  await stopServer();
  await rm(directory, { recursive: true });
});

async function request(path, status, cookie = '', body, headers = {}) {
  const response = await fetch(`${origin}/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status, path);
  if (status === 204) return;
  const payload = await response.json();
  if (response.ok && (path === 'users/register' || path === 'users/login')) {
    const session = response.headers.get('set-cookie');
    assert.match(session, /; HttpOnly/i);
    assert.equal(payload.role, 'USER');
    assert.ok(!('password_hash' in payload));
    return { id: payload.id, cookie: session.split(';')[0] };
  }
  return payload;
}

test('the rules guide defaults to English and keeps the same anchors in Vietnamese', async () => {
  const guides = [];
  for (const query of ['', '?lang=vi']) {
    const response = await fetch(`${origin}/docs${query}`, { headers: { Accept: 'application/json' } });
    assert.equal(response.status, 200);
    guides.push(await response.json());
  }
  const [english, vietnamese] = guides;
  assert.equal(english.title, 'How to play Go');
  assert.equal(vietnamese.title, 'Cẩm nang cờ vây');
  assert.deepEqual(vietnamese.sections.map(({ id }) => id), english.sections.map(({ id }) => id));
  assert.deepEqual(english.sections.filter(section => section.path).map(section => section.path),
    ['Beginner · 9×9', 'Intermediate · 19×19']);
  assert.deepEqual(vietnamese.sections.filter(section => section.path).map(section => section.path),
    ['Nhập môn · 9×9', 'Trung cấp · 19×19']);
});

test('the last neutral point in the beginner lesson reverses a half-point loss', () => {
  const opening = 'D1 F1 D2 F2 D3 F3 D4 F4 D5 F5 D6 F6 D7 F7 D8 F8 D9 pass E1 pass E2 pass E3 pass E4 pass E6 pass E7 pass E8 pass E9 F9 pass';
  for (const [finish, white, neutral, winner] of [['pass', 43.5, 1, 'black'], ['E5 pass pass', 44.5, 0, 'white']]) {
    const game = new GoGame('last-point', 9);
    for (const [index, coord] of `${opening} ${finish}`.split(' ').entries()) {
      const move = coord === 'pass' ? { kind: 'pass' } : { kind: 'move', position: gtpCoordToPosition(coord, 9) };
      game.play(index % 2 ? Stone.White : Stone.Black, move);
    }
    const { score } = game.getSnapshot().result;
    assert.deepEqual([score.blackTotal, score.whiteTotal, score.neutralArea, score.winner], [44, white, neutral, winner]);
  }
});

test('the 66-turn teaching game marks each empty point once and never adds prisoners to area', () => {
  const game = new GoGame('score', 9);
  const record = [
    'C7 E7 G7 E5 C3 C5 G3 F3 D7 D6 F7 G4 E8 E6 C6 G2 H3 H4 G5 J3 H2 J2',
    'F2 H1 C4 F5 B5 D4 D3 H5 G6 E9 E4 D5 F6 E3 F4 D4 D5 D2 E2 G3 C2 E1',
    'D1 G1 F1 D8 C8 F8 D9 E7 F9 G8 E6 H7 H8 J8 G9 J7 H6 J6 pass J5 pass pass',
  ].join(' ').split(' ');
  const captures = { black: 0, white: 0 };
  for (const [index, coord] of record.entries()) {
    const move = coord === 'pass' ? { kind: 'pass' } : { kind: 'move', position: gtpCoordToPosition(coord, 9) };
    game.play(index % 2 ? Stone.White : Stone.Black, move);
    const snapshot = game.getSnapshot();
    if (move.kind === 'pass') assert.equal(snapshot.lastMoveCaptures, undefined);
    else captures[index % 2 ? 'white' : 'black'] += snapshot.lastMoveCaptures;
    assert.deepEqual(snapshot.captures, captures);
  }
  const { board, result: { score } } = game.getSnapshot();
  assert.deepEqual(captures, { black: 16, white: 3 });
  assert.deepEqual([score.blackTotal, score.whiteTotal, score.neutralArea], [59, 27.5, 2]);
  const owners = Object.values(score.territory);
  assert.equal(owners.filter(owner => owner === 'black').length, 31);
  assert.equal(owners.filter(owner => owner === 'white').length, 4);
  assert.equal(score.territory.H9, 'neutral');
  assert.equal(score.territory.J9, 'neutral');
  board.forEach((row, y) => row.forEach((stone, x) => {
    assert.equal(positionToGtpCoord({ x, y }, 9) in score.territory, stone === 'empty');
  }));
  score.territory.J9 = 'white';
  assert.equal(game.getSnapshot().result.score.territory.J9, 'neutral');
});

test('guest bot games retain custom settings and moves after a restart', async () => {
  const snapshots = [];
  for (const boardSize of [9, 19]) {
    const game = await request('games', 201, '', { boardSize, difficulty: 'custom', customVisits: 127 });
    const played = await request(`games/${game.id}/actions`, 200, '', {
      type: 'move', x: 2, y: 3, expectedMoveNumber: game.moveNumber,
    });
    assert.equal(played.botEngine, 'fallback');
    assert.equal(played.board[3][2], 'black');
    assert.ok(played.board.flat().includes('white'));
    snapshots.push(played);
  }

  await stopServer();
  await startServer();
  for (const played of snapshots) {
    const restored = await request(`games/${played.id}`, 200);
    assert.equal(restored.visits, 127);
    assert.equal(restored.botEngine, 'fallback');
    assert.deepEqual(restored.board, played.board);
    await request(`games/${played.id}/actions`, 409, '', { type: 'pass', expectedMoveNumber: 0 });
    const finished = await request(`games/${played.id}/actions`, 200, '', {
      type: 'resign', expectedMoveNumber: restored.moveNumber,
    });
    assert.deepEqual(finished.result, { winner: 'white', reason: 'resignation' });
  }
});

test('bot games require the displayed move number and reject a duplicate pass after the reply', async () => {
  const game = await request('games', 201, '', { boardSize: 9 }, { 'X-Expected-User': 'guest' });
  const actions = `games/${game.id}/actions`;
  for (const expectedMoveNumber of [undefined, null, -1, 0.5, '0']) {
    await request(actions, 400, '', { type: 'pass', expectedMoveNumber });
  }
  await request(actions, 200, '', { type: 'move', x: 4, y: 4, expectedMoveNumber: 0 });
  const pass = { type: 'pass', expectedMoveNumber: 2 };
  const replied = await request(actions, 200, '', pass);
  assert.equal(replied.moveNumber, 4);
  assert.equal(replied.status, 'active');
  assert.equal(replied.toMove, 'black');
  await request(actions, 409, '', pass);
  assert.deepEqual(await request(`games/${game.id}`, 200), replied);
});

test('a stale tab cannot pass, resign or place a stone when Black gets the turn back', async () => {
  const host = await request('users/register', 201, '', { username: 'host', password: 'test-only' });
  const guest = await request('users/register', 201, '', { username: 'guest', password: 'test-only' });
  const room = await request('games', 201, host.cookie, { opponentType: 'HUMAN', boardSize: 9 });
  await request('games/join', 200, guest.cookie, { inviteCode: room.inviteCode });
  const actions = `games/${room.id}/actions`;
  await request(actions, 200, host.cookie, { type: 'move', x: 4, y: 4, expectedMoveNumber: 0 });
  const passed = await request(actions, 200, guest.cookie, { type: 'pass', expectedMoveNumber: 1 });
  assert.equal(passed.moveNumber, 2);
  assert.equal(passed.status, 'active');
  await request(actions, 401, '', { type: 'pass', expectedMoveNumber: 0 });
  for (const action of [{ type: 'pass' }, { type: 'resign' }, { type: 'move', x: 3, y: 3 }]) {
    const conflict = await request(actions, 409, host.cookie, { ...action, expectedMoveNumber: 0 });
    assert.match(conflict.error, /The board has changed/);
  }
  assert.deepEqual(await request(`games/${room.id}`, 200, host.cookie), passed);
});

test('illegal moves explain the rule at the displayed point and preserve the turn', async () => {
  const register = (username) => request('users/register', 201, '', { username, password: 'test-only' });
  const black = await register('ko-black');
  const white = await register('ko-white');
  const room = await request('games', 201, black.cookie, { opponentType: 'HUMAN', boardSize: 9 });
  let board = await request('games/join', 200, white.cookie, { inviteCode: room.inviteCode });

  async function play(x, y, expectedError) {
    const { cookie } = board.toMove === 'black' ? black : white;
    const move = { type: 'move', x, y, expectedMoveNumber: board.moveNumber };
    const response = await request(`games/${room.id}/actions`, expectedError ? 400 : 200, cookie, move);
    if (expectedError) {
      assert.match(response.error, expectedError);
      assert.deepEqual(await request(`games/${room.id}`, 200, cookie), board);
    } else {
      board = response;
    }
  }

  await play(0, 7);
  await play(0, 7, /A2 is occupied/);
  await play(0, 8);
  await play(8, 1);
  await play(1, 7);
  await play(7, 0);
  await play(8, 0, /Suicide at J9/);
  await play(2, 8);
  await play(1, 8);
  await play(0, 8, /Ko at A1/);
});

test('account changes cannot read, cancel or resign under the wrong identity', async () => {
  const register = (username) => request('users/register', 201, '', { username, password: 'testing' });
  const black = await register('tab-black');
  const white = await register('tab-white');
  const room = await request('games', 201, black.cookie, { opponentType: 'HUMAN', boardSize: 9 });
  const path = `games/${room.id}`;
  await request(`${path}/cancel`, 409, black.cookie, {}, { 'X-Expected-User': white.id });
  const joined = await request('games/join', 200, white.cookie, { inviteCode: room.inviteCode });
  const stale = { 'X-Expected-User': black.id };
  for (const lookup of [path, `games/code/${room.inviteCode}`]) {
    await request(lookup, 409, white.cookie, undefined, stale);
    assert.deepEqual(await request(lookup, 200, white.cookie), joined);
  }
  for (const type of ['pass', 'resign']) {
    const conflict = await request(`${path}/actions`, 409, white.cookie, { type, expectedMoveNumber: 0 }, stale);
    assert.match(conflict.error, /session has changed/);
  }
  assert.deepEqual(await request(path, 200, black.cookie, undefined, stale), joined);
});

test('either seated player may resign while waiting, and the result survives replay', async () => {
  const register = (username) => request('users/register', 201, '', { username, password: 'testing' });
  const black = await register('resign-black');
  const white = await register('resign-white');
  const bystander = await register('resign-other');
  const resign = { type: 'resign', expectedMoveNumber: 0 };
  for (const [player, winner] of [[white, 'black'], [black, 'white']]) {
    const room = await request('games', 201, black.cookie, { opponentType: 'HUMAN', boardSize: 9 });
    const path = `games/${room.id}`;
    const actions = `${path}/actions`;
    await request(actions, 400, black.cookie, resign);
    await request('games/join', 200, white.cookie, { inviteCode: room.inviteCode });
    await request(actions, 403, bystander.cookie, resign);
    await request(actions, 403, white.cookie, { type: 'pass', expectedMoveNumber: 0 });
    if (player === black) {
      await request(actions, 200, black.cookie, { type: 'move', x: 3, y: 5, expectedMoveNumber: 0 });
      await request(actions, 409, black.cookie, resign);
    }
    const submission = { ...resign, expectedMoveNumber: player === white ? 0 : 1 };
    const finished = await request(actions, 200, player.cookie, submission, { 'X-Expected-User': player.id });
    assert.equal(finished.status, 'finished');
    assert.deepEqual(finished.result, { winner, reason: 'resignation' });
    await request(actions, 400, player.cookie, submission);
    await stopServer();
    await startServer();
    for (const side of [black, white]) assert.deepEqual(await request(path, 200, side.cookie), finished);
  }
});

test('logout revokes the cookie and login restores only the verified profile', async () => {
  const credentials = { username: 'returning', password: 'test-only' };
  await request('users/register', 400, '', { ...credentials, password: 'đ'.repeat(37) });
  await request('users/register', 400, '', { ...credentials, role: 'ADMIN' });
  const player = await request('users/register', 201, '', credentials);
  assert.equal((await request('users/me', 200, player.cookie)).user.id, player.id);
  await request('users/logout', 204, player.cookie, {});
  assert.equal((await request('users/me', 200, player.cookie)).user, null);
  const failedLogin = await request('users/login', 401, '', { ...credentials, password: 'incorrect' });
  assert.equal(failedLogin.error, 'Incorrect username or password.');
  const signedIn = await request('users/login', 200, '', credentials);
  assert.equal(signedIn.id, player.id);
  assert.notEqual(signedIn.cookie, player.cookie);
  assert.equal((await request('users/me', 200, signedIn.cookie)).user.id, player.id);
  const game = await request('games', 201, signedIn.cookie, { boardSize: 9 });
  await request(`games/${game.id}`, 401);
  await request(`games/code/${game.inviteCode}`, 404);
  await stopServer();
  await startServer();
  const restored = await request(`games/${game.id}`, 200, signedIn.cookie);
  assert.equal(restored.creatorId, player.id);
});

test('only the host can cancel a waiting room and only participants can play', async () => {
  const register = (username) => request('users/register', 201, '', { username, password: 'test-only' });
  const host = await register('black');
  const guest = await register('white');
  const outsider = await register('outsider');
  const settings = { opponentType: 'HUMAN', boardSize: 9 };
  await request('games', 401, '', settings);
  await request('games', 400, host.cookie, { ...settings, creatorId: outsider.id });
  const staleProfile = { 'X-Expected-User': outsider.id };
  const conflict = await request('games', 409, host.cookie, settings, staleProfile);
  assert.match(conflict.error, /Your session has changed/);
  await request('games', 409, host.cookie, { boardSize: 9 }, { 'X-Expected-User': 'guest' });
  await request('games', 409, '', { boardSize: 9 }, staleProfile);
  assert.deepEqual((await request(`users/${host.id}/games`, 200, host.cookie)).games, []);
  const waiting = await request('games', 201, host.cookie, settings);
  const waitingHistory = await request(`users/${host.id}/games`, 200, host.cookie);
  assert.equal(waitingHistory.games[0].opponent_name, null);
  assert.equal(waitingHistory.games[0].to_move, null);
  await request(`games/${waiting.id}/cancel`, 403, outsider.cookie, {});
  await request(`games/${waiting.id}/cancel`, 204, host.cookie, {});
  await request(`games/${waiting.id}`, 404, host.cookie);

  const password = 'private-room';
  const privateRoom = { ...settings, gameMode: 'PRIVATE', password };
  const room = await request('games', 201, host.cookie, privateRoom, { 'X-Expected-User': host.id });
  const invite = { inviteCode: room.inviteCode, password };
  await request(`games/${room.id}`, 403, outsider.cookie);
  await request(`games/code/${room.inviteCode}`, 403, outsider.cookie);
  await request('games/join', 400, host.cookie, invite);
  await request('games/join', 401, '', invite);
  await request('games/join', 400, guest.cookie, { ...invite, playerId: outsider.id });
  const wrongPassword = await request('games/join', 400, guest.cookie, { ...invite, password: 'incorrect' });
  assert.equal(wrongPassword.error, 'Incorrect room password.');
  await request('games/join', 409, guest.cookie, invite, staleProfile);
  const joined = await request('games/join', 200, guest.cookie, invite, { 'X-Expected-User': guest.id });
  assert.equal(joined.blackPlayerId, host.id);
  assert.equal(joined.whitePlayerId, guest.id);
  await request(`games/${room.id}/cancel`, 400, host.cookie, {});

  const actions = `games/${room.id}/actions`;
  const pass = { type: 'pass', expectedMoveNumber: 0 };
  await request(actions, 401, '', pass);
  await request(actions, 403, outsider.cookie, pass);
  await request(`${actions}?playerId=${host.id}`, 403, guest.cookie, pass);
  assert.equal((await request(actions, 200, host.cookie, pass)).toMove, 'white');
  const active = await request(`users/${guest.id}/games`, 200, guest.cookie);
  assert.equal(active.games[0].to_move, 'white');
  const finished = await request(actions, 200, guest.cookie, { type: 'pass', expectedMoveNumber: 1 });
  assert.equal(finished.result.reason, 'area_score');
  assert.equal(finished.result.score.whiteKomi, 7.5);
  assert.equal(Object.values(finished.result.score.territory).filter(owner => owner === 'neutral').length, 81);
  await request(`users/${host.id}/games`, 403, outsider.cookie);
  for (const player of [host, guest]) {
    const history = await request(`users/${player.id}/games`, 200, player.cookie);
    assert.deepEqual(history.games.map((game) => game.id), [room.id]);
    assert.equal(history.games[0].opponent_name, player === host ? 'white' : 'black');
    assert.equal(history.games[0].to_move, null);
    assert.ok(!('password_game_hash' in history.games[0]));
  }
});
