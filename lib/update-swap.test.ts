import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { SWAP_SCRIPT } from "./update-swap.ts";

/** Runs the script on fake bundles; `open` and `mv` are stubs on the PATH. */
function swap(t: TestContext, failMv?: "old" | "new") {
  const dir = mkdtempSync(join(tmpdir(), "atelier swap-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const at = (name: string) => join(dir, name);
  for (const [app, version] of [
    ["Atelier.app", "old"],
    ["staging.app", "new"],
  ]) {
    mkdirSync(at(app));
    writeFileSync(join(at(app), "version"), version);
  }
  writeFileSync(at("Atelier-2.dmg"), "");
  mkdirSync(at("bin"));
  const stub = (name: string, body: string) =>
    writeFileSync(join(at("bin"), name), `#!/bin/bash\n${body}\n`, {
      mode: 0o755,
    });
  stub("open", `echo "$1" >> "${at("opened")}"`);
  if (failMv === "old") {
    stub("mv", "exit 1");
  } else if (failMv === "new") {
    // A copy to another volume that stops half-way.
    stub(
      "mv",
      `case "$1" in *staging.app) mkdir "$2"; exit 1;; esac; exec /bin/mv "$@"`,
    );
  }
  const run = spawnSync(
    "/bin/bash",
    [
      ...["-c", SWAP_SCRIPT, "swap", at("staging.app"), at("Atelier.app")],
      // A pid no system hands out: the app has quit.
      ...[at("Atelier-2.dmg"), "99999999", dir],
    ],
    { env: { ...process.env, PATH: `${at("bin")}:${process.env.PATH}` } },
  );
  return {
    code: run.status,
    version: readFileSync(join(at("Atelier.app"), "version"), "utf8"),
    opened: readFileSync(at("opened"), "utf8")
      .trim()
      .split("\n")
      .map((p) => p.slice(dir.length + 1)),
    inside: readdirSync(at("Atelier.app")),
    backup: existsSync(at("Atelier.app.bak")),
    dmg: existsSync(at("Atelier-2.dmg")),
  };
}

test("the swap installs the new version and opens it", (t) => {
  assert.deepEqual(swap(t), {
    code: 0,
    version: "new",
    opened: ["Atelier.app"],
    inside: ["version"],
    backup: false,
    dmg: false,
  });
});

test("a folder that can't be written reopens the old app and the DMG", (t) => {
  assert.deepEqual(swap(t, "old"), {
    code: 1,
    version: "old",
    opened: ["Atelier.app", "Atelier-2.dmg"],
    inside: ["version"],
    backup: false,
    dmg: true,
  });
});

test("a half-finished copy is replaced by the old version", (t) => {
  assert.deepEqual(swap(t, "new"), {
    code: 1,
    version: "old",
    opened: ["Atelier.app", "Atelier-2.dmg"],
    inside: ["version"],
    backup: false,
    dmg: true,
  });
});
