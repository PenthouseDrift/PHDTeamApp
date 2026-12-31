import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(
  new URL("../public/sw.js", import.meta.url),
  "utf8",
);

function worker(host) {
  const listeners = {};
  const calls = [];
  const location = new URL(host);
  runInNewContext(script, {
    URL,
    self: {
      location,
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
      skipWaiting: async () => calls.push("install"),
      clients: { claim: async () => calls.push("claim") },
    },
    caches: { match: async () => "cached bundle" },
  });
  const request = {
    method: "GET",
    url: new URL("/_next/static/chunks/editor.js", location).href,
  };
  return { listeners, calls, request };
}

test("Local updates replace stale workers and leave development requests to the browser", async () => {
  for (const host of [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
  ]) {
    const { listeners, calls, request } = worker(host);
    const waitUntil = (promise) => promise;
    await listeners.install({ waitUntil });
    await listeners.activate({ waitUntil });
    assert.deepEqual(calls, ["install", "claim"]);
    listeners.fetch({
      request,
      respondWith: () => assert.fail("intercepted localhost bundle"),
    });
  }
});

test("Published site still uses the offline cache for static bundles", async () => {
  const { listeners, request } = worker("https://app.penthousedrift.com");
  let result;
  listeners.fetch({
    request,
    respondWith: (value) => {
      result = value;
    },
  });
  assert.equal(await result, "cached bundle");
});
