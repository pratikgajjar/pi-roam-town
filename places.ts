// The names of the places agents are in, none for one right in Pi.
import { Pi } from "@earendil-works/pi-roam/v1";
import { useTargetNames } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import type { AgentRow } from "./agents.ts";

export function usePlaces(rows: readonly AgentRow[]): (row: AgentRow) => string | undefined {
	const parents = useMemo(() => [...new Set(rows.map((row) => row.parent))].sort(), [rows]);
	const names = useTargetNames({ workspaces: parents }).workspaces;
	return (row) => {
		const place = names.get(row.parent);
		return place === undefined || place.kind === Pi.name ? undefined : place.name || undefined;
	};
}
