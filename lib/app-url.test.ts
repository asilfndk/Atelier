import assert from "node:assert/strict";
import { test } from "node:test";
import { isAppUrl, isWebUrl } from "./app-url.ts";

test("isAppUrl accepts only the app's own pages", () => {
  const file =
    "file:///Applications/Atelier.app/Contents/Resources/app.asar/out/";
  const dev = "http://localhost:3000/";
  const cases: [string, string, boolean][] = [
    [`${file}index.html`, file, true],
    [`${file}_next/x.js`, file, true],
    [`${file}../secret.html`, file, false],
    ["file:///tmp/evil.html", file, false],
    ["https://example.com/", file, false],
    ["http://localhost:3000/", dev, true],
    ["http://localhost:3000/?x=1", dev, true],
    ["http://localhost:3001/", dev, false],
    ["http://localhost:3000.evil.com/", dev, false],
    ["file:///tmp/evil.html", dev, false],
    ["", file, false],
    ["not a url", dev, false],
  ];
  for (const [url, base, want] of cases)
    assert.equal(isAppUrl(url, base), want, `${url} vs ${base}`);
});

test("isWebUrl allows only http(s)", () => {
  assert.equal(isWebUrl("https://www.zara.com/tr/"), true);
  assert.equal(isWebUrl("http://example.com"), true);
  assert.equal(isWebUrl("about:blank"), false);
  assert.equal(isWebUrl("file:///etc/passwd"), false);
  assert.equal(isWebUrl("zoommtg://join"), false);
  assert.equal(isWebUrl("javascript:alert(1)"), false);
  assert.equal(isWebUrl("garbage"), false);
});
