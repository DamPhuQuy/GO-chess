export const columns = "ABCDEFGHJKLMNOPQRST";

export function getCoordinate({ x, y }, size) {
  return columns[x] + (size - y);
}

export function getPosition(coordinate, size) {
  return { x: columns.indexOf(coordinate[0]), y: size - Number(coordinate.slice(1)) };
}

export function createPosition({ size = 9, black = "", white = "" }) {
  const board = Array.from({ length: size }, () => Array(size).fill("empty"));
  for (const [color, stones] of Object.entries({ black, white })) {
    for (const coordinate of stones.split(" ").filter(Boolean)) {
      const { x, y } = getPosition(coordinate, size);
      board[y][x] = color;
    }
  }
  return { board, size };
}

function getNeighbors({ x, y }, size) {
  return [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 }, { x, y: y + 1 }]
    .filter(point => point.x >= 0 && point.y >= 0 && point.x < size && point.y < size);
}

export function getGroup(board, start) {
  const color = board[start.y][start.x];
  if (color === "empty") return { stones: [], liberties: new Set() };
  const stones = [start];
  const seen = new Set([getCoordinate(start, board.length)]);
  const liberties = new Set();
  for (const stone of stones) {
    for (const neighbor of getNeighbors(stone, board.length)) {
      const coordinate = getCoordinate(neighbor, board.length);
      const adjacent = board[neighbor.y][neighbor.x];
      if (adjacent === "empty") liberties.add(coordinate);
      if (adjacent === color && !seen.has(coordinate)) {
        seen.add(coordinate);
        stones.push(neighbor);
      }
    }
  }
  return { stones, liberties };
}

export function getLibertyMarks(liberties) {
  return Object.fromEntries([...liberties].map(point => [point, "liberty"]));
}

// Local diagrams only. Live moves and results always come from the game server.
export function playStudyMove(position, point, color) {
  const { size } = position;
  if (position.board[point.y][point.x] !== "empty") return { error: "occupied" };
  const board = position.board.map(row => [...row]);
  board[point.y][point.x] = color;
  let captured = 0;
  for (const neighbor of getNeighbors(point, size)) {
    const adjacent = board[neighbor.y][neighbor.x];
    if (adjacent === "empty" || adjacent === color) continue;
    const group = getGroup(board, neighbor);
    if (group.liberties.size > 0) continue;
    for (const { x, y } of group.stones) board[y][x] = "empty";
    captured += group.stones.length;
  }
  const { liberties } = getGroup(board, point);
  if (!liberties.size) return { error: "suicide" };
  if (position.previousBoard?.every((row, y) => row.every((stone, x) => stone === board[y][x]))) {
    return { error: "ko" };
  }
  return { size, board, previousBoard: position.board, lastMove: point, captured, liberties };
}

export function getStudyLine(start, moves, first = "black") {
  const positions = [start];
  let color = first;
  for (const coordinate of moves) {
    const next = playStudyMove(positions.at(-1), getPosition(coordinate, start.size), color);
    if (next.error) throw new Error(`Invalid study move ${coordinate}: ${next.error}`);
    positions.push(next);
    color = color === "black" ? "white" : "black";
  }
  return positions;
}
