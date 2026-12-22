import assert from "node:assert/strict";
import { test } from "node:test";
import { DateTime } from "luxon";
import { createRelay } from "./relay.js";
import { findDueReminders } from "./reminders.js";

const NOW = DateTime.fromISO("2026-01-01T00:00:00Z", { zone: "utc" });
const contest = (id, hours) => ({
  id,
  event: "Round #1",
  host: "codeforces.com",
  href: "https://codeforces.com/contest/1",
  duration: 7200,
  start: NOW.plus({ hours }).toISO(),
  end: NOW.plus({ hours: hours + 2 }).toISO(),
});
const user = { chat_id: 7, timezone: "Asia/Kolkata" };
const due = (contests, sent = []) =>
  findDueReminders(contests, [user], new Set(sent), NOW);
const types = (list) => list.map(({ record }) => record.reminder_type);

test("picks the right reminder for the time left", () => {
  const contests = [-1, 0, 0.5, 1, 1.1, 24, 24.1].map((h, i) => contest(i, h));
  assert.deepEqual(types(due(contests)), ["1hr", "1hr", "24hr", "24hr"]);
});

test("skips recorded reminders but still sends the 1hr one", () => {
  const sent = ["7-Codeforces-1-24hr"];
  assert.equal(due([contest(1, 20)], sent).length, 0);
  assert.equal(due([contest(1, 0.5)], sent).length, 1);
});

test("a rescheduled contest gets a new key", () => {
  assert.notEqual(due([contest(1, 20)])[0].key, due([contest(1, 21)])[0].key);
});

const relayWith = (...responses) => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, ...options });
    const [status, body] = responses.shift();
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, relay: createRelay({ url: "http://r/", apiKey: "k", fetch }) };
};

test("send posts the message with its idempotency key", async () => {
  const { calls, relay } = relayWith([202, { id: "n1" }]);
  await relay.send("key-1", -100123, "hi");
  assert.equal(calls[0].url, "http://r/v1/notifications");
  assert.equal(calls[0].headers["Idempotency-Key"], "key-1");
  assert.equal(JSON.parse(calls[0].body).recipient, "-100123");
});

test("a reused key counts as accepted, other errors do not", async () => {
  const reused = "Idempotency-Key was already used with a different request body";
  const { relay } = relayWith(
    [422, { detail: reused }],
    [422, { detail: [{ msg: "invalid body" }] }],
    [503, {}]
  );
  await relay.send("k", 1, "x");
  await assert.rejects(relay.send("k", 1, "x"), /422/);
  await assert.rejects(relay.send("k", 1, "x"), /503/);
});

test("only blocked users are reported, and only once", async () => {
  const { calls, relay } = relayWith(
    [202, { id: "a" }],
    [202, { id: "b" }],
    [202, { id: "c" }],
    [200, { status: "failed", error_code: "recipient_blocked" }],
    [200, { status: "sent", error_code: null }],
    [200, { status: "queued", error_code: "provider_error" }],
    [200, { status: "sent", error_code: null }]
  );
  for (const chat of [1, 2, 3]) await relay.send(`k${chat}`, chat, "x");
  const blocked = [];
  await relay.checkPending(async (chat) => blocked.push(chat));
  await relay.checkPending(async (chat) => blocked.push(chat));
  assert.deepEqual(blocked, [1]);
  assert.equal(calls.length, 7);
});
