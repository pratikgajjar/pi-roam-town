// What fills a context: the prompt in effect, the tools, the messages by kind, and the map drawn of them.
import assert from "node:assert/strict";
import { it } from "node:test";
import { cellsOf, copyOf, countedOf, type Entry, piecesOf } from "../context-report.ts";

const usage = { input: 10, cacheRead: 900, cacheWrite: 50, output: 40, reasoning: 30, totalTokens: 1000, cost: {} };
const ENTRIES = [
	{
		id: 1,
		kind: "pi.system",
		messages: [
			{
				role: "system",
				content: "You are Pi.",
				sections: {
					where: "x".repeat(400),
					gone: "bye",
					skills: "Use them:\n<skill><name>recall</name><description>find</description></skill>",
					workspace_instructions: "Be kind.",
				},
				toolsAdded: [
					{ name: "bash", description: "Runs.", parameters: { type: "object" } },
					{ name: "old", description: "Old.", parameters: {} },
				],
			},
		],
	},
	{
		id: 2,
		kind: "pi.system",
		messages: [{ role: "system", content: "", sections: { gone: null }, toolsRemoved: [{ name: "old" }] }],
	},
	{ id: 3, kind: "pi.compaction", messages: [{ role: "user", content: "Before: much.", timestamp: 5 }] },
	{
		id: 4,
		kind: "pi.user",
		messages: [{ role: "user", content: [{ type: "text", text: "Look" }, { type: "image" }], timestamp: 6 }],
	},
	{
		id: 5,
		kind: "pi.assistant",
		messages: [
			{
				role: "assistant",
				timestamp: 7,
				usage,
				content: [
					{ type: "thinking", thinking: "Hm, yes." },
					{ type: "text", text: "On it." },
					{ type: "toolCall", id: "a", name: "bash", arguments: { command: "ls" } },
				],
			},
		],
	},
	{
		id: 6,
		kind: "pi.tool",
		messages: [{ role: "toolResult", toolName: "bash", content: [{ type: "text", text: "a\nb" }], timestamp: 8 }],
	},
] as unknown as readonly Entry[];

it("names every piece by its kind, the prompt as it is in effect", () => {
	const pieces = piecesOf(ENTRIES);
	const of = (kind: string) => pieces.filter((piece) => piece.kind === kind).map(({ label }) => label);
	assert.deepEqual(of("prompt"), ["base", "where"]);
	assert.deepEqual(of("memory"), ["workspace_instructions"]);
	assert.deepEqual(of("skills"), ["skills", "recall"]);
	assert.deepEqual(of("tools"), ["bash"]);
	assert.deepEqual(
		[of("summary"), of("user"), of("text"), of("calls"), of("output")],
		[["summary"], ["user"], ["text"], ["bash"], ["bash"]],
	);
	assert.equal(pieces.find(({ label }) => label === "where")?.tokens, 100);
	assert.equal(pieces.find(({ kind }) => kind === "user")?.tokens, 1_201, "an image counts");
	assert.equal(
		pieces.find(({ kind }) => kind === "thinking")?.tokens,
		30,
		"hidden thinking counts as the provider says",
	);
	assert.equal(new Set(pieces.map(({ id }) => id)).size, pieces.length);
	assert.equal(countedOf(ENTRIES), 1_000);
	assert.equal(countedOf([]), null);
});

it("copies kinds whole, under headings", () => {
	const text = copyOf(piecesOf(ENTRIES), ["tools", "memory"]);
	assert.match(text, /^# Memory\n\n## workspace_instructions\n\nBe kind\.\n\n# Tools\n\n## bash\n\nRuns\./);
	assert.ok(!text.includes("Look"));
});

it("draws a window's cells: what is there, what is free, what is kept", () => {
	const cells = cellsOf(
		[
			{ kind: "prompt", tokens: 100 },
			{ kind: "user", tokens: 1 },
		],
		1_000,
		200,
		100,
	);
	const count = (kind: string) => cells.filter((cell) => cell === kind).length;
	assert.deepEqual(
		[cells.length, count("prompt"), count("user"), count("free"), count("reserve")],
		[100, 10, 1, 69, 20],
	);
	const full = cellsOf([{ kind: "output", tokens: 5_000 }], 1_000, 200, 100);
	assert.ok(full.length === 100 && full.every((cell) => cell === "output"));
});
