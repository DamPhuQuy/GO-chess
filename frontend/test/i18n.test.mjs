import assert from "node:assert/strict";
import test from "node:test";
import { getNoticeMessage } from "../src/messages.js";

const english = (en) => en;
const vietnamese = (en, vi) => vi;

test("switching languages reuses the current notice and preserves game and player details", () => {
  const account = { username: "Player_2" };
  assert.match(getNoticeMessage(account, english), /signed in as Player_2/);
  assert.match(getNoticeMessage(account, vietnamese), /đổi sang Player_2/);
  const switched = { ...account, type: "status", color: "white" };
  assert.equal(getNoticeMessage(switched, english), "Signed in as Player_2. You play White.");
  assert.equal(getNoticeMessage(switched, vietnamese), "Đã đăng nhập với tên Player_2. Bạn cầm Trắng.");
  const restore = { message: "Game not found.", isGameRestore: true };
  assert.equal(getNoticeMessage(restore, vietnamese), "Chưa khôi phục được ván trước. Không tìm thấy ván cờ.");
  assert.equal(getNoticeMessage(restore, english), "Could not restore your previous game. Game not found.");
  assert.equal(getNoticeMessage({ message: "Incorrect room password." }, vietnamese), "Mật khẩu phòng không đúng.");
});

test("illegal move messages retain their coordinates in Vietnamese", () => {
  for (const [message, expected] of [
    ["E5 is occupied. Choose an empty point.", "E5 đã có quân."],
    ["Suicide at T19. Choose a move that leaves your group at least one liberty.", "Tự sát ở T19."],
    ["Ko at D9. Play elsewhere before recapturing.", "Ko ở D9."],
  ]) {
    assert.ok(getNoticeMessage({ message }, vietnamese).startsWith(expected));
    assert.equal(getNoticeMessage({ message }, english), message);
  }
});
