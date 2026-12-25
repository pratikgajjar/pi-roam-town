// The router's rules: who serves, who is skipped, and what a refusal says of its account.
import assert from "node:assert/strict";
import { it } from "node:test";
import { candidates, earlier, refusalOf, type Setup, STICKY_MS, withHold } from "../routes.ts";

const ALL = ["claude", "radius", "spare"];
const NONE: Setup = { order: [], off: [] };
const NOW = 1_000_000_000;
const MINUTE = 60_000;

it("tries the person's order first, then the rest as listed, never one turned off", () => {
	assert.deepEqual(candidates(ALL, NONE, [], undefined, NOW), ALL);
	assert.deepEqual(candidates(ALL, { order: ["spare"], off: ["radius"] }, [], undefined, NOW), ["spare", "claude"]);
});

it("skips a held account until its hold ends", () => {
	const holds = [{ provider: "claude", until: NOW + 1, reason: "limit" as const }];
	assert.deepEqual(candidates(ALL, NONE, holds, undefined, NOW), ["radius", "spare"]);
	assert.deepEqual(candidates(ALL, NONE, holds, undefined, NOW + 1), ALL);
});

it("keeps a conversation on its account while its cache is warm and the account can serve", () => {
	const last = { provider: "radius", at: NOW };
	assert.deepEqual(candidates(ALL, NONE, [], last, NOW + STICKY_MS - 1), ["radius", "claude", "spare"]);
	assert.deepEqual(candidates(ALL, NONE, [], last, NOW + STICKY_MS), ALL);
	const holds = [{ provider: "radius", until: NOW + MINUTE, reason: "busy" as const }];
	assert.deepEqual(candidates(ALL, NONE, holds, last, NOW), ["claude", "spare"]);
	assert.deepEqual(candidates(ALL, { order: [], off: ["radius"] }, [], last, NOW), ["claude", "spare"]);
});

it("holds an account for its limit, its login or an outage", () => {
	const of = (error: string) => refusalOf("claude", error, NOW);
	assert.deepEqual(of("429 rate_limit_error"), { provider: "claude", until: NOW + 15 * MINUTE, reason: "limit" });
	assert.equal(of('402 {"error":"insufficient credits"}')?.reason, "limit");
	assert.deepEqual(of("401 invalid x-api-key"), { provider: "claude", until: NOW + 60 * MINUTE, reason: "login" });
	assert.equal(of("529 overloaded_error")?.reason, "busy");
	assert.equal(of("fetch failed")?.reason, "busy");
});

it("waits as long as a refusal says, a week at most", () => {
	const until = (error: string) => (refusalOf("claude", error, NOW)?.until ?? 0) - NOW;
	assert.equal(until("429: usage limit reached. Try again in 2h 5m"), 125 * MINUTE);
	assert.equal(until("429 retry after 30 seconds"), 30_000);
	assert.equal(until("429 usage limit, resets in 90 days"), 7 * 24 * 60 * MINUTE);
});

it("leaves the request's own fault to the conversation: no other account would answer it", () => {
	for (const error of [
		"400 invalid_request_error: messages.3 is malformed",
		"prompt is too long: 1200000 tokens > 1000000 maximum",
		"This content was flagged for possible policy violation",
		"403 our safeguards flagged this message",
		"something nobody has seen",
	])
		assert.equal(refusalOf("claude", error, NOW), undefined, error);
});

it("keeps one hold per account and drops those over", () => {
	const old = { provider: "radius", until: NOW - 1, reason: "busy" as const };
	const first = { provider: "claude", until: NOW + 1, reason: "busy" as const };
	const second = { provider: "claude", until: NOW + 9, reason: "limit" as const };
	assert.deepEqual(withHold([old, first], second, NOW), [second]);
});

it("moves an account one place earlier", () => {
	assert.deepEqual(earlier(ALL, "spare"), ["claude", "spare", "radius"]);
	assert.deepEqual(earlier(ALL, "claude"), ALL);
});
