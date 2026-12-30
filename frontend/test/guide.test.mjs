import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getCoordinate, getGroup, getPosition, getStudyLine, playStudyMove } from "../src/board.js";
import { getGuideLine, guideExamples } from "../src/pages/guideExamples.js";
import { chapters } from "../src/pages/textbook.js";

const [english, vietnamese] = ["guide.json", "guide.vi.json"].map(file =>
  JSON.parse(readFileSync(new URL(`../../backend/src/docs/${file}`, import.meta.url), "utf8")));

const coords = text => text.match(/\b[A-HJ-T]\d{1,2}\b/g)?.sort();

test("both guides link to the same 17 lessons and explain every step of every example", () => {
  const examples = new Set();
  assert.equal(english.sections.length, 21);
  assert.equal(vietnamese.sections.length, english.sections.length);
  assert.deepEqual(english.sections.slice(0, 13).map(section => section.id), [
    "muc-tieu-va-ban-co", "bat-dau-va-luot-di", "nhom-khi-va-atari", "bat-quan", "luat-nuoc-di",
    "song-chet-va-seki", "ket-thuc-va-tinh-diem", "choi-trong-ung-dung", "chien-luoc-khai-cuoc",
    "trung-cuoc-va-giao-tranh", "chien-thuat-co-ban", "cuoc-tan-va-sai-lam", "tu-dien",
  ]);
  assert.equal(new Set(english.sections.map(section => section.id)).size, english.sections.length);
  assert.deepEqual(vietnamese.sources.map(source => source.url), english.sources.map(source => source.url));
  assert.deepEqual(new Set(english.sections.flatMap(section => section.chapters)), new Set(chapters.map((_, i) => i + 1)));
  for (const [index, section] of english.sections.entries()) {
    const translation = vietnamese.sections[index];
    assert.equal(translation.id, section.id);
    assert.deepEqual(translation.chapters, section.chapters);
    assert.deepEqual(translation.blocks.map(block => block.type), section.blocks.map(block => block.type));
    for (const [order, block] of section.blocks.entries()) {
      if (block.type !== "diagram") continue;
      const example = guideExamples[block.example];
      const translated = translation.blocks[order];
      const line = getGuideLine(example);
      assert.equal(translated.example, block.example);
      examples.add(block.example);
      assert.equal(block.notes.length, block.example === "score" ? 2 : line.length);
      assert.equal(translated.notes.length, block.notes.length);
      for (const [step, note] of block.notes.entries()) {
        assert.ok(note && translated.notes[step]);
        assert.notEqual(note, translated.notes[step]);
        assert.deepEqual(coords(translated.notes[step]), coords(note), block.example);
      }
    }
  }
  assert.deepEqual(examples, new Set(Object.keys(guideExamples)));
  assert.equal(examples.size, 32);
});

test("each practice path has four paired exercises with legal, localized alternatives", () => {
  const practice = english.sections.slice(13);
  assert.deepEqual(practice.filter(section => section.path).map(section => section.id), ["cuu-quan-9x9", "huong-choi-19x19"]);
  for (const [index, section] of practice.entries()) {
    const translation = vietnamese.sections[index + 13];
    assert.ok(section.chapters.length);
    assert.ok(section.blocks.some(block => block.type === "check"));
    assert.equal(section.blocks.filter(block => block.type === "diagram").length, 2);
    for (const [order, block] of section.blocks.entries()) {
      const translated = translation.blocks[order];
      if (block.title) assert.notEqual(translated.title, block.title);
      if (block.text) assert.deepEqual(coords(translated.text), coords(block.text));
      if (block.type !== "diagram") continue;
      const example = guideExamples[block.example];
      const line = getGuideLine(example);
      const { size } = line[0];
      assert.equal(size, index < 4 ? 9 : 19);
      assert.deepEqual(Object.keys(translated.alternatives), Object.keys(block.alternatives));
      for (const [step, replies] of Object.entries(block.alternatives)) {
        const colors = example.first === "white" ? ["white", "black"] : ["black", "white"];
        const localized = translated.alternatives[step];
        assert.deepEqual(Object.keys(localized), Object.keys(replies));
        for (const [coordinate, reply] of Object.entries(replies)) {
          const point = getPosition(coordinate, size);
          assert.notDeepEqual(point, line[Number(step) + 1].lastMove);
          assert.equal(playStudyMove(line[step], point, colors[step % 2]).error, undefined, `${block.example} ${coordinate}`);
          assert.notEqual(localized[coordinate], reply);
          assert.deepEqual(coords(localized[coordinate]), coords(reply), `${block.example} ${coordinate}`);
        }
      }
    }
  }
});

test("an extension can cost three stones, and running after the sacrifice loses two", () => {
  const rescue = getGuideLine(guideExamples.captureToEscape);
  const extension = getGuideLine(guideExamples.punishExtension);
  assert.deepEqual(getStudyLine(rescue[0], ["D4"])[1].board, extension[0].board);
  assert.equal(extension[1].captured, 3);
  assert.equal(rescue[1].captured, 1);
  assert.deepEqual(getGroup(rescue[1].board, getPosition("C5", 9)).liberties, new Set(["D4", "E5"]));
  assert.equal(rescue[3].liberties.size, 5);
  const sacrifice = getGuideLine(guideExamples.sacrifice);
  assert.deepEqual(getGroup(sacrifice[4].board, getPosition("D7", 9)).liberties, new Set(["E7"]));
  assert.deepEqual(sacrifice[5].liberties, new Set(["E8"]));
  assert.equal(sacrifice[6].captured, 2);
});

test("the vital points in a straight three and straight four give different outcomes", () => {
  const three = getGuideLine(guideExamples.straightThree);
  assert.equal(three.at(-1).captured, 10);
  for (const end of ["D9", "F9"]) {
    const saved = getStudyLine(three[0], [end, "E9"]).at(-1);
    assert.equal(saved.captured, 1);
    assert.deepEqual(saved.liberties, new Set(["D9", "F9"]));
  }
  const four = getGuideLine(guideExamples.straightFour);
  const [, mistake, extension, capture] = getStudyLine(four[1], ["D9", "F9", "G9"], "white");
  assert.equal(mistake.captured, 0);
  assert.deepEqual(extension.liberties, new Set(["G9"]));
  assert.equal(capture.captured, 2);
  assert.deepEqual(capture.liberties, new Set(["E9", "F9"]));
  for (const [step, eyes] of [[2, ["D9", "G9"]], [4, ["E9", "G9"]]]) {
    for (const eye of eyes) assert.equal(playStudyMove(four[step], getPosition(eye, 9), "black").error, "suicide");
  }
});

test("a whole-board threat changes who can recapture the ko", () => {
  const urgent = getGuideLine(guideExamples.urgent);
  assert.equal(getStudyLine(urgent[0], ["K17", "Q5"]).at(-1).captured, 3);
  assert.deepEqual(getGroup(urgent[1].board, getPosition("P5", 19)).liberties, new Set(["O5"]));
  assert.equal(urgent[2].liberties.size, 3);
  const answer = getGuideLine(guideExamples.answerThreat);
  const ignore = getGuideLine(guideExamples.ignoreThreat);
  const premature = getStudyLine(answer[0], ["G19", "B19"]);
  assert.equal(playStudyMove(premature[1], getPosition("E19", 19), "white").error, "suicide");
  assert.equal(premature[2].captured, 3);
  assert.deepEqual(answer[2], ignore[2]);
  assert.equal(playStudyMove(answer[1], getPosition("D19", 19), "white").error, "ko");
  assert.equal(playStudyMove(answer[4], getPosition("E19", 19), "black").error, "ko");
  assert.deepEqual(getGroup(answer[4].board, getPosition("C19", 19)).liberties, new Set(["B19"]));
  assert.equal(getStudyLine(answer[4], ["B19", "A19"]).at(-1).captured, 4);
  assert.deepEqual(answer.slice(1).map(position => position.captured), [1, 0, 0, 1]);
  assert.deepEqual(ignore.slice(1).map(position => position.captured), [1, 0, 3, 3]);
});

test("group liberties, captures, eyes and tactical continuations match the examples", () => {
  const last = name => getGuideLine(guideExamples[name]).at(-1);
  const { board } = getGuideLine(guideExamples.opening)[0];
  for (const [coord, liberties] of [["A1", 2], ["A5", 3], ["E5", 4]]) {
    assert.equal(playStudyMove({ size: 9, board }, getPosition(coord, 9), "black").liberties.size, liberties);
  }
  assert.deepEqual(last("escape").liberties, new Set(["D4", "F4", "E3"]));
  assert.equal(last("corner").captured, 1);
  const doubleAtari = getGuideLine(guideExamples.doubleAtari)[1];
  assert.deepEqual(getGroup(doubleAtari.board, getPosition("C4", 9)).liberties, new Set(["C3"]));
  assert.deepEqual(getGroup(doubleAtari.board, getPosition("D5", 9)).liberties, new Set(["E4"]));
  assert.equal(last("doubleAtari").captured, 1);
  assert.equal(getStudyLine(doubleAtari, ["C3", "E4"], "white").at(-1).captured, 2);
  for (const eye of ["G9", "J9"]) {
    assert.equal(playStudyMove(last("eyes"), getPosition(eye, 9), "white").error, "suicide");
  }
  const afterPass = { ...last("eyes"), previousBoard: last("eyes").board };
  assert.equal(getStudyLine(afterPass, ["G9", "J9"]).at(-1).captured, 7);
  assert.equal(last("falseEye").captured, 2);
  const [seki] = getGuideLine(guideExamples.seki);
  for (const point of ["A9", "C9"]) {
    assert.deepEqual(getGroup(seki.board, getPosition(point, 9)).liberties, new Set(["B9", "C8"]));
  }
  assert.equal(last("seki").captured, 5);
  assert.equal(getStudyLine(seki, ["B9", "C8"], "white").at(-1).captured, 6);
  assert.equal(last("ladder").captured, 6);
  assert.equal(last("net").captured, 3);
  assert.deepEqual(last("breaker").liberties, new Set(["H7", "H8", "G9"]));
});

test("capturing before the second pass removes the last white stone and secures C9", () => {
  const [start, end] = getGuideLine(guideExamples.beforePassing);
  assert.deepEqual(getGroup(start.board, getPosition("C9", 9)).liberties, new Set(["C8"]));
  assert.equal(playStudyMove(start, getPosition("C8", 9), "white").error, "suicide");
  assert.equal(end.captured, 1);
  assert.equal(end.board.flat().filter(stone => stone === "black").length, 42);
  assert.equal(end.board.flat().filter(stone => stone === "empty").length, 39);
});

test("the teaching score marks exactly the 37 empty points and accounts for all 81 points", () => {
  const { score } = guideExamples;
  const [{ board, size }] = getGuideLine(score);
  const counts = { black: 0, white: 0, neutral: 0 };
  board.forEach((row, y) => row.forEach((stone, x) => {
    const mark = score.marks[getCoordinate({ x, y }, size)];
    assert.equal(!!mark, stone === "empty");
    counts[mark || stone]++;
  }));
  assert.equal(Object.keys(score.marks).length, 37);
  assert.deepEqual(counts, { black: 59, white: 20, neutral: 2 });
  assert.equal(counts.black - counts.white - 7.5, 31.5);
  const continuation = getStudyLine({ board, size }, ["H9", "J9"]);
  assert.equal(continuation[1].captured + continuation[2].captured, 0);
  assert.equal(continuation[2].board.flat().filter(stone => stone === "black").length, 29);
  assert.equal(continuation[2].board.flat().filter(stone => stone === "white").length, 17);
});
