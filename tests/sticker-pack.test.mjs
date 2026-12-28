// Run with: node --experimental-strip-types --test tests/sticker-pack.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { STICKERS, stickerId, stickerMessage } from "../lib/sticker-pack.ts";

test("each original sticker makes a unique exact round-trip", () => {
  assert.equal(STICKERS.length, 8);
  assert.equal(new Set(STICKERS.map(({ id }) => stickerMessage(id))).size, STICKERS.length);
  for (const { id } of STICKERS) {
    assert.equal(stickerId(stickerMessage(id)), id);
  }
});

test("ordinary text and unknown, hostile or malformed markers remain text", () => {
  for (const body of [
    null, undefined, "", "Hello", ":chat73-sticker:fake:", ":chat73-sticker:Happy:",
    " :chat73-sticker:happy:", ":chat73-sticker:happy: ", ":chat73-sticker:happy:\n",
    ":chat73-sticker:../happy:", ":chat73-sticker:<script>:", ":chat73-sticker:__proto__:",
    ":chat73-sticker:happy::chat73-sticker:sad:", "look :chat73-sticker:happy:"
  ]) {
    assert.equal(stickerId(body), null, JSON.stringify(body));
  }
});
