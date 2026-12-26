// What a conversation's next request holds, by kind, each piece with its size: about 4 characters a token, as pi
// estimates it. Pure. The idea and the kinds are pi-context-view's (Dmitry Makarov, MIT), a pi extension.
import type { Message } from "@earendil-works/pi-roam/v1/worker";

export const KINDS = [
	"prompt",
	"memory",
	"skills",
	"tools",
	"user",
	"text",
	"thinking",
	"calls",
	"output",
	"summary",
] as const;
export type Kind = (typeof KINDS)[number];
const TITLES: Record<Kind, string> = {
	prompt: "System prompt",
	memory: "Memory",
	skills: "Skills",
	tools: "Tools",
	user: "User messages",
	text: "Agent text",
	thinking: "Agent thinking",
	calls: "Tool calls",
	output: "Tool output",
	summary: "Summaries",
};
/** One piece: `label` names it among its kind (a tool, a file, a section), `at` is when it came. */
export type Piece = {
	readonly id: string;
	readonly kind: Kind;
	readonly label: string;
	readonly tokens: number;
	readonly at: number | null;
	readonly text: string;
};
/** An entry of the context with the model messages it gives. */
export type Entry = { readonly id: number; readonly kind: string; readonly messages: readonly Message[] };

/** What an image costs, about: pi's own estimate. */
const IMAGE_TOKENS = 1_200;
const tokensOf = (chars: number): number => Math.ceil(chars / 4);

type Part = { readonly type: string; readonly text?: string };
type Block = { readonly text: string; readonly tokens: number };
function blockOf(content: string | readonly Part[]): Block {
	if (typeof content === "string") return { text: content, tokens: tokensOf(content.length) };
	const chars = content.reduce((sum, { text = "" }) => sum + text.length, 0);
	const images = content.filter(({ type }) => type === "image").length;
	const text = content.map((part) => (part.type === "text" ? (part.text ?? "") : `[${part.type}]`)).join("\n");
	return { text, tokens: tokensOf(chars) + images * IMAGE_TOKENS };
}

/** A prompt section's kind, by its key and its text: Pi Roam's own name them. */
function sectionKind(key: string): Kind {
	if (/skill/i.test(key)) return "skills";
	return /agents.?(md|file)|workspace_instructions|memory/i.test(key) ? "memory" : "prompt";
}
/** The skills of a skills section, one by one; the section whole where it isn't that. */
function skillsOf(text: string): readonly { readonly name: string; readonly text: string }[] {
	return [...text.matchAll(/<skill>[\s\S]*?<\/skill>/g)].flatMap(([skill]) => {
		const name = /<name>([^<]*)<\/name>/.exec(skill)?.[1];
		return name === undefined ? [] : [{ name, text: skill }];
	});
}

/** The prompt and tools in effect: system messages replayed in order, a later one changing or removing a section. */
function promptOf(entries: readonly Entry[]): readonly Piece[] {
	const base: string[] = [];
	const sections = new Map<string, string>();
	const tools = new Map<string, string>();
	for (const message of entries.flatMap((entry) => entry.messages)) {
		if (message.role !== "system") continue;
		const { text } = blockOf(message.content);
		if (text !== "") base.push(text);
		for (const [key, value] of Object.entries(message.sections ?? {}))
			if (value === null) sections.delete(key);
			else sections.set(key, value);
		for (const tool of message.toolsRemoved ?? []) tools.delete(tool.name);
		for (const tool of message.toolsAdded ?? [])
			tools.set(tool.name, `${tool.description}\n\n${JSON.stringify(tool.parameters, null, 2)}`);
	}
	const piece = (id: string, kind: Kind, label: string, text: string): Piece => ({
		id,
		kind,
		label,
		tokens: tokensOf(text.length),
		at: null,
		text,
	});
	return [
		...base.map((text, at) => piece(`base:${at}`, "prompt", "base", text)),
		...[...sections].flatMap(([key, text]) => {
			const kind = sectionKind(key);
			const skills = kind === "skills" ? skillsOf(text) : [];
			if (skills.length === 0) return [piece(`section:${key}`, kind, key, text)];
			const rest = skills
				.reduce((left, skill) => left.replace(skill.text, ""), text)
				.replace(/\s*\n\s*/g, "\n")
				.trim();
			return [
				...(rest === "" ? [] : [piece(`section:${key}`, kind, key, rest)]),
				...skills.map((skill) => piece(`skill:${skill.name}`, kind, skill.name, skill.text)),
			];
		}),
		...[...tools].map(([name, text]) => piece(`tool:${name}`, "tools", name, text)),
	];
}

function messagePieces(entry: Entry): readonly Piece[] {
	return entry.messages.flatMap((message, n): readonly Piece[] => {
		const id = `entry:${entry.id}.${n}`;
		if (message.role === "system") return [];
		const at = message.timestamp;
		if (message.role === "user") {
			const { text, tokens } = blockOf(message.content);
			// A compaction's or a handoff's text stands for what came before it.
			const summary = entry.kind === "pi.compaction" || entry.kind === "pi.reset";
			return [{ id, kind: summary ? "summary" : "user", label: summary ? "summary" : "user", tokens, at, text }];
		}
		if (message.role === "toolResult") {
			const { text, tokens } = blockOf(message.content);
			return [{ id, kind: "output", label: message.toolName, tokens, at, text }];
		}
		const pieces = message.content.map((part, m): Piece => {
			const own = `${id}.${m}`;
			if (part.type === "text")
				return { id: own, kind: "text", label: "text", tokens: tokensOf(part.text.length), at, text: part.text };
			if (part.type === "thinking") {
				const { thinking } = part;
				return {
					id: own,
					kind: "thinking",
					label: "thinking",
					tokens: tokensOf(thinking.length),
					at,
					text: thinking,
				};
			}
			const text = JSON.stringify(part.arguments, null, 2);
			return {
				id: own,
				kind: "calls",
				label: part.name,
				tokens: tokensOf(part.name.length + JSON.stringify(part.arguments).length),
				at,
				text,
			};
		});
		// The provider's count of the thinking, where it is more than the text shows: some of it is hidden.
		const shown = pieces.reduce((sum, piece) => sum + (piece.kind === "thinking" ? piece.tokens : 0), 0);
		const hidden = Math.max(0, (message.usage.reasoning ?? 0) - shown);
		const first = pieces.findIndex((piece) => piece.kind === "thinking");
		return pieces.map((piece, m) => (m === first ? { ...piece, tokens: piece.tokens + hidden } : piece));
	});
}

export const piecesOf = (entries: readonly Entry[]): readonly Piece[] =>
	[...promptOf(entries), ...entries.flatMap(messagePieces)].filter(({ tokens }) => tokens > 0);

/** The pieces of `kinds` as one text, each kind and piece under its heading. */
export const copyOf = (pieces: readonly Piece[], kinds: readonly Kind[]): string =>
	KINDS.filter((kind) => kinds.includes(kind))
		.map((kind) => ({ kind, own: pieces.filter((piece) => piece.kind === kind) }))
		.filter(({ own }) => own.length > 0)
		.map(({ kind, own }) =>
			[`# ${TITLES[kind]}`, ...own.map(({ label, text }) => `## ${label}\n\n${text}`)].join("\n\n"),
		)
		.join("\n\n");

/** What the last request held by the provider's count, its answer with it: the next one starts from there. */
export function countedOf(entries: readonly Entry[]): number | null {
	const last = entries
		.flatMap((entry) => entry.messages)
		.findLast((message) => message.role === "assistant" && message.usage.input + message.usage.cacheRead > 0);
	if (last?.role !== "assistant") return null;
	const { input, cacheRead, cacheWrite, output } = last.usage;
	return input + cacheRead + cacheWrite + output;
}

export type Cell = Kind | "free" | "reserve";
/**
 * `count` cells for a window of `size` tokens: each kind's share of the pieces, then what is free, then the room kept
 * for the answer. A kind that is there has a cell at least.
 */
export function cellsOf(
	totals: readonly { readonly kind: Kind; readonly tokens: number }[],
	size: number,
	reserve: number,
	count: number,
): readonly Cell[] {
	const cells: Cell[] = [];
	for (const { kind, tokens } of totals) {
		const own = Math.max(1, Math.round((tokens / size) * count));
		for (let n = 0; n < own && cells.length < count; n++) cells.push(kind);
	}
	const kept = Math.min(count - cells.length, Math.round((reserve / size) * count));
	while (cells.length < count - kept) cells.push("free");
	while (cells.length < count) cells.push("reserve");
	return cells;
}
