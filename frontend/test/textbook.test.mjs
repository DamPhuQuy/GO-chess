import assert from "node:assert/strict";
import test from "node:test";
import { bookURL, chapters, getChapters, getExerciseBoard, getExerciseLine, getPosition } from "../src/pages/textbook.js";
import { statSync } from "node:fs";
import { getGroup, playStudyMove } from "../src/board.js";

test("Vietnamese lessons keep the same diagrams, solutions and PDF references", () => {
  const vietnamese = getChapters("vi");
  assert.deepEqual(getChapters("en"), chapters);
  assert.equal(vietnamese.length, chapters.length);
  assert.equal(vietnamese[0].title, "Bàn cờ, quân cờ và luật chơi");
  assert.match(vietnamese[13].lesson, /7,5 điểm cho Trắng/);
  assert.equal(vietnamese.at(-1).title, "Khai cuộc");
  for (const [index, chapter] of chapters.entries()) {
    const { title, lesson, question, hint, solution } = vietnamese[index];
    const translation = { title, lesson, question, hint, solution };
    for (const [field, text] of Object.entries(translation)) {
      assert.ok(text?.length, chapter.title);
      assert.notEqual(text, chapter[field], chapter.title);
    }
    assert.deepEqual(vietnamese[index], { ...chapter, ...translation });
  }
});

test("chapter and review links match the printed contents on page 3", () => {
  assert.ok(statSync(new URL(`../public${bookURL}`, import.meta.url)).size > 0);
  assert.deepEqual(chapters.map(({ page }) => page), [5, 13, 46, 60, 78, 102, 106, 120, 130, 141, 148, 158, 167, 178, 201, 225, 249]);
  assert.deepEqual(chapters.map(({ review }) => review).filter(Boolean), [42, 56, 75, 100, 195, 261]);
  chapters.forEach(({ page, figurePage }, index) => {
    assert.ok(figurePage >= page && figurePage < (chapters[index + 1]?.page ?? 274));
  });
});

test("all diagrams have distinct points and an empty answer, including the ko capture", () => {
  assert.deepEqual(getPosition("J9", 9), { x: 8, y: 0 });
  assert.deepEqual(getPosition("Q4", 19), { x: 15, y: 15 });
  for (const chapter of chapters) {
    const initial = getExerciseBoard(chapter, false);
    const solved = getExerciseBoard(chapter, true);
    const { x, y } = solved.lastMove;
    assert.equal(initial.board[y][x], "empty", chapter.title);
    assert.equal(solved.board[y][x], "black", chapter.title);
    for (const color of ["black", "white"]) {
      const count = initial.board.flat().filter(stone => stone === color).length;
      assert.equal(count, chapter[color].split(" ").filter(Boolean).length, chapter.title);
    }
  }
  const ko = chapters[9];
  assert.equal(getExerciseBoard(ko, false).board[0][3], "white");
  assert.equal(getExerciseBoard(ko, true).board[0][3], "empty");
});

test("the capturing race distinguishes a missed move, suicide and a legal snapback", () => {
  const line = getExerciseLine(chapters[8]);
  const play = (step, move, color) => playStudyMove(line[step], getPosition(move, 9), color);
  assert.equal(play(0, "J9", "black").error, "suicide");
  assert.equal(play(0, "A1", "black").error, undefined);
  assert.equal(play(0, "H8", "black").error, "occupied");
  assert.equal(line.length, 10);
  assert.deepEqual(line.map(position => position.captured ?? 0), [0, 0, 0, 0, 0, 0, 2, 0, 1, 8]);
  const liberties = point => line.map(({ board }) => getGroup(board, getPosition(point, 9)).liberties.size);
  assert.deepEqual(liberties("E8"), [6, 6, 5, 4, 3, 2, 2, 2, 2, 5]);
  assert.deepEqual(liberties("G9"), [4, 3, 3, 2, 2, 1, 2, 1, 1, 0]);
  assert.deepEqual([...getGroup(line[7].board, getPosition("G9", 9)).liberties], ["H9"]);
  assert.equal(line[0].board[0][8], "empty");
});

test("ko blocks immediate recapture for either color and allows the delayed return", () => {
  const line = getExerciseLine(chapters[9]);
  assert.equal(playStudyMove(line[1], getPosition("D9", 9), "white").error, "ko");
  assert.equal(line[4].captured, 1);
  assert.equal(line[4].board[0][3], "white");
  assert.equal(playStudyMove(line[4], getPosition("E9", 9), "black").error, "ko");
});
