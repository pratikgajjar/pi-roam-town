// A Claude subscription's own words: its limits, who is signed in, and which limit counts for a model.
import assert from "node:assert/strict";
import { it } from "node:test";
import { leftOf, profileOf, tightest, windowsOf } from "../usage.ts";

const AT = "2026-12-27T00:00:00Z";
const NOW = Date.parse("2026-12-25T00:00:00Z");
const LIMITS = {
	limits: [
		{ kind: "session", percent: 20, resets_at: AT },
		{ kind: "weekly_all", percent: 38.5, resets_at: AT },
		{ kind: "weekly_scoped", percent: 90, resets_at: AT, scope: { model: { display_name: "Fable" } } },
		{ kind: "weekly_all", percent: null },
	],
};

it("reads the limits, and the older named ones", () => {
	assert.deepEqual(
		windowsOf(LIMITS).map(({ label, used, scope }) => [label, used, scope]),
		[
			["5h", 20, null],
			["7d", 38.5, null],
			["7d", 90, "fable"],
		],
	);
	assert.deepEqual(windowsOf({ five_hour: { utilization: 7, resets_at: AT }, seven_day: null }), [
		{ label: "5h", used: 7, resetAt: Date.parse(AT), scope: null },
	]);
	for (const odd of [undefined, null, "x", [], { limits: {} }]) assert.deepEqual(windowsOf(odd), []);
});

it("picks the limit that runs out first for the model, a scoped one for its own models only", () => {
	const windows = windowsOf(LIMITS);
	assert.equal(tightest(windows, "claude-opus-5-6", NOW)?.used, 38.5);
	assert.equal(tightest(windows, "claude-fable-5-2", NOW)?.used, 90);
	assert.equal(leftOf({ label: "7d", used: 38.5, resetAt: Date.parse(AT), scope: null }, NOW), 61);
	assert.equal(leftOf({ label: "7d", used: 100, resetAt: NOW, scope: null }, NOW), 100);
});

it("reads who is signed in", () => {
	assert.deepEqual(profileOf({ account: { email: "a@b.c" }, organization: { organization_type: "claude_max" } }), {
		email: "a@b.c",
		plan: "max",
	});
	assert.deepEqual(profileOf(null), { email: null, plan: null });
});
