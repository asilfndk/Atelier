import assert from "node:assert/strict";
import { test } from "node:test";
import { logLine } from "./log-line.ts";

const AT = new Date(0);
const HEAD = "1970-01-01T00:00:00.000Z [warn] ";

test("logLine joins texts, objects and errors", () => {
  assert.equal(
    logLine(AT, "warn", ["a", { b: 1 }, undefined]),
    `${HEAD}a {"b":1} undefined\n`,
  );
  assert.match(logLine(AT, "warn", [new Error("boom")]), /Error: boom\n {4}/);
});

test("logLine keeps a store's text from forging an entry", () => {
  const line = logLine(AT, "warn", [`x\n${HEAD}forged\r\u2028\u001b[31mred`]);
  assert.equal(
    line,
    `${HEAD}x\n    ${HEAD}forged\\u000d\\u2028\\u001b[31mred\n`,
  );
});

test("logLine cuts an endless text", () => {
  assert.ok(logLine(AT, "warn", ["x".repeat(1e6), "y"]).length < 8100);
});
