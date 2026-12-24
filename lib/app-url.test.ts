import assert from "node:assert/strict";
import { test } from "node:test";
import { httpsUrl, isAppUrl, isWebUrl } from "./app-url.ts";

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

test("httpsUrl upgrades http, keeps https as written and rejects the rest", () => {
  const cases: [string, string | null][] = [
    ["http://www.zara.com/tr/a.html?x=1", "https://www.zara.com/tr/a.html?x=1"],
    ["HTTP://www.zara.com:80/a", "https://www.zara.com/a"],
    ["https://shop.mango.com/tr/kadın", "https://shop.mango.com/tr/kadın"],
    ["file:///etc/passwd", null],
    ["ftp://www.zara.com/a", null],
    ["www.zara.com/a", null],
  ];
  for (const [url, want] of cases) assert.equal(httpsUrl(url), want, url);
});
