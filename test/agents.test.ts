// The board's rules: what needs the reader, in which order, and what the search finds; a piece stays on its board.
import assert from "node:assert/strict";
import { it } from "node:test";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { type AgentRow, byState, matches, stateOf } from "../agents.ts";
import { type BlockState, frame, tagOf } from "../blocks.ts";

/** A session's row; what a test doesn't name is an idle, read session's. */
function row(over: { id?: string; name?: string; attention?: string; answeredAt?: number; readAt?: number }): AgentRow {
	return {
		row: over.id ?? "s-0000001",
		name: over.name ?? "Fix the queue",
		attention: over.attention ?? "none",
		summary: { answeredAt: over.answeredAt ?? 0 },
		marks: over.readAt === undefined ? {} : { [ReadAt.name]: over.readAt },
	} as unknown as AgentRow;
}

it("needs the reader once it failed or answered something unread", () => {
	assert.equal(stateOf(row({ attention: "failed" })), "needs");
	assert.equal(stateOf(row({ attention: "needs-you" })), "needs");
	assert.equal(stateOf(row({ answeredAt: 20, readAt: 10 })), "needs");
	assert.equal(stateOf(row({ answeredAt: 20, readAt: 20 })), "done");
	assert.equal(stateOf(row({ answeredAt: 20 })), "needs", "answered in a session never opened");
	assert.equal(stateOf(row({})), "done", "nothing answered yet");
	assert.equal(stateOf(row({ attention: "working", answeredAt: 20, readAt: 10 })), "working");
});

it("puts needs-you first, keeping each state's own order", () => {
	const rows = [
		row({ id: "a", readAt: 1 }),
		row({ id: "b", attention: "working" }),
		row({ id: "c", attention: "failed" }),
		row({ id: "d", attention: "failed" }),
	];
	assert.deepEqual(
		byState(rows).map((each) => String(each.row)),
		["c", "d", "b", "a"],
	);
});

it("finds an agent by its name, its place or its tag", () => {
	const agent = row({ id: "01a2-fa7d57d", name: "Fix the queue" });
	assert.ok(matches(agent, "mem-zero", " QUEUE "));
	assert.ok(matches(agent, "mem-zero", "mem"));
	assert.ok(matches(agent, undefined, tagOf(agent.row)));
	assert.ok(!matches(agent, "mem-zero", "postmortem"));
});

it("draws every piece whole on its board, at any tick", () => {
	for (const state of ["working", "needs", "done"] satisfies BlockState[])
		for (let agent = 0; agent < 60; agent++)
			for (let tick = 0; tick < 90; tick++) {
				const grid = frame(tagOf(`${agent}-session`), state, 5, 4, tick);
				assert.ok(grid.length === 4 && grid.every((cells) => cells.length === 5));
				assert.ok(grid.flat().filter((cell) => cell !== null && cell.dot !== true).length >= 4);
			}
});
