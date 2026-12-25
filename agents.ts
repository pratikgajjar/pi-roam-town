// A session as an agent on the board: what it asks of the reader, and the board's filters. Pure.
import type { SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { markOf, reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { type BlockState, tagOf } from "./blocks.ts";

export type AgentRow = SelectionRow<WorkspaceId>;
export type Filter = "all" | BlockState;

/** Whether it answered in a session the reader never opened: Pi's own `unread` leaves those out (no mark stored). */
function neverOpened(row: AgentRow): boolean {
	const answered = row.summary?.answeredAt;
	return row.marks[ReadAt.name] === undefined && typeof answered === "number" && answered > 0;
}

/** An agent needs the reader once it failed or answered something they haven't read; an idle one is done. */
export function stateOf(row: AgentRow): BlockState {
	if (row.attention === "needs-you") return "needs";
	switch (markOf(row)) {
		case "working":
			return "working";
		case "failed":
		case "unread":
			return "needs";
		case "idle":
			return neverOpened(row) ? "needs" : "done";
	}
}

/** Why it needs the reader: a failure's reason where it has one. */
export function failureOf(row: AgentRow): { readonly failed: boolean; readonly reason: string | undefined } {
	return { failed: markOf(row) === "failed", reason: reasonOf(row) };
}

/** Whether `row` is found by `term` in its name, its place's name or its tag. */
export function matches(row: AgentRow, place: string | undefined, term: string): boolean {
	const wanted = term.trim().toLowerCase();
	if (wanted === "") return true;
	return [row.name, place ?? "", tagOf(row.row)].some((text) => text.toLowerCase().includes(wanted));
}

const RANK: Record<BlockState, number> = { needs: 0, working: 1, done: 2 };

/** Needs you first, then working, then done, each in the list's own order (the newest activity first). */
export function byState(rows: readonly AgentRow[]): readonly AgentRow[] {
	return [...rows].sort((a, b) => RANK[stateOf(a)] - RANK[stateOf(b)]);
}
