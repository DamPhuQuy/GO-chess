import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';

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
  await request('users/login', 401, '', { ...credentials, password: 'incorrect' });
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
  await request('games/join', 400, guest.cookie, { ...invite, password: 'incorrect' });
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
  const finished = await request(actions, 200, guest.cookie, pass);
  assert.equal(finished.result.reason, 'area_score');
  assert.equal(finished.result.score.whiteKomi, 7.5);
  await request(`users/${host.id}/games`, 403, outsider.cookie);
  for (const player of [host, guest]) {
    const history = await request(`users/${player.id}/games`, 200, player.cookie);
    assert.deepEqual(history.games.map((game) => game.id), [room.id]);
    assert.ok(!('password_game_hash' in history.games[0]));
  }
});
