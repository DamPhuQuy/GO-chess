import { createPosition, getStudyLine } from "../board.js";
import { chapters, getExerciseLine } from "./textbook.js";

const chase = { black: "E6 E7 F5 G5", white: "F6" };
const rescue = { black: "C5 D5 E6 F5", white: "B5 C6 D6 C4 E5 D3" };

export const guideExamples = {
  opening: { moves: "C7 G3 E5", shouldShowLiberties: true },
  corner: { moves: "A2 A1 B1", shouldShowLiberties: true },
  escape: { chapter: 1, shouldShowLiberties: true },
  doubleAtari: { chapter: 2, moves: "D4 E4 C3" },
  ko: { chapter: 10, canTest: true },
  eyes: { chapter: 3, shouldShowLiberties: true, canTest: true },
  falseEye: { black: "A8 B9", white: "A7 B8 C9", moves: "A9", first: "white", shouldShowLiberties: true },
  seki: {
    black: "C9 D9 D8 D7 A7 A6 B6 C6",
    white: "A9 A8 B8 B7 C7 E9 E8 E7 D6",
    moves: "B9 C8",
    marks: { B9: "liberty", C8: "liberty" },
  },
  score: {
    black: "D9 F9 G9 C8 E8 H8 C7 D7 F7 G7 C6 E6 F6 G6 H6 B5 D5 G5 C4 E4 F4 C3 D3 C2 E2 F2 D1 F1",
    white: "J8 H7 J7 J6 H5 J5 G4 H4 E3 F3 G3 J3 G2 J2 G1 H1",
    marks: {
      ...Object.fromEntries("A9 B9 A8 C9 B8 A7 B7 A6 B6 A5 A4 B4 A3 B3 A2 B2 A1 B1 C1 E9 D8 F8 G8 E7 D6 C5 E5 F5 D4 D2 E1".split(" ").map(key => [key, "black"])),
      J4: "white", H3: "white", H2: "white", J1: "white", H9: "neutral", J9: "neutral",
    },
  },
  beforePassing: {
    black: "B9 D9 A8 B8 D8 E8 F8 H8 C7 D7 F7 G7 J7 C6 E6 G6 H6 B5 C5 D5 E5 G5 B4 D4 F4 G4 H4 J4 B3 C3 F3 J3 B2 C2 E2 F2 G2 H2 A1 C1 F1",
    white: "C9",
    moves: "C8",
  },
  extension: { chapter: 4 },
  bamboo: { chapter: 7, moves: "E7 E6 F6" },
  ladder: { ...chase, moves: "G6 F7 F8 G7 H7 G8 G9 H8 J8 H9 J9" },
  net: { ...chase, moves: "G7 F7 F8 G6 H6" },
  breaker: { ...chase, white: "F6 G8", moves: "G6 F7 F8 G7", shouldShowLiberties: true },
  dame: {
    black: "D1 D2 D3 D4 D5 D6 D7 D8 D9 E6 E7 E8 E9",
    white: "F1 F2 F3 F4 F5 F6 F7 F8 F9 E1 E2 E3 E4",
    moves: "E5",
  },
  captureToEscape: { ...rescue, moves: "E4 D4 E5", shouldShowLiberties: true },
  punishExtension: { ...rescue, black: rescue.black + " D4", first: "white", moves: "E4" },
  straightThree: { chapter: 6, moves: "E9 D9 F9" },
  straightFour: {
    black: "A9 B9 J9 A8 J8 A7 B7 C7 D7 E7 F7 G7 H7 J7",
    white: "C9 H9 B8 C8 D8 E8 F8 G8 H8",
    moves: "E9 F9 E5 D9",
    canTest: true,
  },
  efficientShape: { chapter: 11, moves: "E6 F5 E5" },
  sacrifice: { chapter: 8, moves: "B7 C8 B6 D8 E7 E8" },
  sealGap: {
    black: "D1 D2 D4 D5 D6 D7 D8 D9 E6 E7 E8 E9",
    white: "F1 F2 F3 F4 F5 F6 F7 F8 F9 E1 E2 E3 E4",
    moves: "D3 E5",
  },
  halfPoint: {
    black: "D1 D2 D3 D4 D5 D6 D7 D8 D9 E1 E2 E3 E4 E6 E7 E8 E9",
    white: "F1 F2 F3 F4 F5 F6 F7 F8 F9",
    first: "white",
    moves: "E5",
  },
};

export function getGuideLine(example) {
  const start = example.chapter ? chapters[example.chapter - 1] : example;
  if (example.chapter && !example.moves) return getExerciseLine(start);
  return getStudyLine(createPosition(start), example.moves?.split(" ") ?? [], example.first);
}
