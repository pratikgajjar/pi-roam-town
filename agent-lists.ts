// The two lists every part of the look reads, each held once per place that shows it.
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { useSelection } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { type AgentRow, byState, stateOf } from "./agents.ts";
import { AllAgents, LiveAgents } from "./contract.ts";

const NONE: readonly AgentRow[] = [];

/** The live agents, needs-you first, and how many of each; `more`: the list has further pages, so counts are at least. */
export function useLiveAgents(screen: string) {
	const list = useSelection(LiveAgents, { workspace: PI_WORKSPACE, screen });
	const rows = list.kind === "ready" ? list.rows : NONE;
	return useMemo(() => {
		// Never opened and nothing answered yet: nothing to say of it here.
		const sorted = byState(rows.filter((row) => stateOf(row) !== "done"));
		const needs = sorted.filter((row) => stateOf(row) === "needs").length;
		const working = sorted.filter((row) => stateOf(row) === "working").length;
		return { list, rows: sorted, needs, working };
	}, [list, rows]);
}

/** Every agent, the newest activity first, a page at a time. */
export function useAllAgents(screen: string) {
	return useSelection(AllAgents, { workspace: PI_WORKSPACE, screen });
}
