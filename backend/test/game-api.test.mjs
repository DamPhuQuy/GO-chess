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

async function request(path, status, cookie = '', body) {
  const response = await fetch(`${origin}/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, 'Content-Type': 'application/json' },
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
    const played = await request(`games/${game.id}/actions`, 200, '', { type: 'move', x: 2, y: 3 });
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
    const finished = await request(`games/${played.id}/actions`, 200, '', { type: 'resign' });
    assert.deepEqual(finished.result, { winner: 'white', reason: 'resignation' });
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
  const waiting = await request('games', 201, host.cookie, settings);
  const waitingHistory = await request(`users/${host.id}/games`, 200, host.cookie);
  assert.equal(waitingHistory.games[0].opponent_name, null);
  assert.equal(waitingHistory.games[0].to_move, null);
  await request(`games/${waiting.id}/cancel`, 403, outsider.cookie, {});
  await request(`games/${waiting.id}/cancel`, 204, host.cookie, {});
  await request(`games/${waiting.id}`, 404, host.cookie);

  const password = 'private-room';
  const room = await request('games', 201, host.cookie, { ...settings, gameMode: 'PRIVATE', password });
  const invite = { inviteCode: room.inviteCode, password };
  await request(`games/${room.id}`, 403, outsider.cookie);
  await request(`games/code/${room.inviteCode}`, 403, outsider.cookie);
  await request('games/join', 400, host.cookie, invite);
  await request('games/join', 401, '', invite);
  await request('games/join', 400, guest.cookie, { ...invite, playerId: outsider.id });
  const wrongPassword = await request('games/join', 400, guest.cookie, { ...invite, password: 'incorrect' });
  assert.equal(wrongPassword.error, 'Incorrect room password.');
  const joined = await request('games/join', 200, guest.cookie, invite);
  assert.equal(joined.blackPlayerId, host.id);
  assert.equal(joined.whitePlayerId, guest.id);
  await request(`games/${room.id}/cancel`, 400, host.cookie, {});

  const actions = `games/${room.id}/actions`;
  const pass = { type: 'pass' };
  await request(actions, 401, '', pass);
  await request(actions, 403, outsider.cookie, pass);
  await request(`${actions}?playerId=${host.id}`, 403, guest.cookie, pass);
  assert.equal((await request(actions, 200, host.cookie, pass)).toMove, 'white');
  const active = await request(`users/${guest.id}/games`, 200, guest.cookie);
  assert.equal(active.games[0].to_move, 'white');
  const finished = await request(actions, 200, guest.cookie, pass);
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
