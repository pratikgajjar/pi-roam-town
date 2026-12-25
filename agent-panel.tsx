// The agent panel, a view beside a session: every live agent and the last few done, the open one marked.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { homePath, useLinkHref, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import { AgentLine } from "./agent-card.tsx";
import { useAllAgents, useLiveAgents } from "./agent-lists.ts";
import styles from "./agents.module.css";
import { type AgentRow, stateOf } from "./agents.ts";
import { AgentsApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { usePlaces } from "./places.ts";

const DONE_SHOWN = 6;
const NONE: readonly AgentRow[] = [];

/** The panel as a view of a session's area, for a window too narrow for the shell's. */
export function AgentPanelView({ session }: SidePartProps<undefined>) {
	return <AgentPanel current={session as string as WorkspaceId} />;
}

/** The panel; `current`: the session the page shows. */
export function AgentPanel({ current }: { readonly current: WorkspaceId | undefined }) {
	const { t } = useMessages(messages);
	const live = useLiveAgents("panel");
	const all = useAllAgents("panel");
	const links = useLinks();
	const href = useLinkHref();
	const allRows = all.kind === "ready" ? all.rows : NONE;
	const rows = useMemo(
		() => [...live.rows, ...allRows.filter((row) => stateOf(row) === "done").slice(0, DONE_SHOWN)],
		[live.rows, allRows],
	);
	const placeOf = usePlaces(rows);
	return (
		<div className={styles.panel} data-sova-panel="">
			<div className={styles.panelHead}>
				<span>{t("agentPanel")}</span>
				<a href={href(homePath([], AgentsApp))}>
					{t("allCount", all.kind === "ready" ? `${allRows.length}${all.moreAfter ? "+" : ""}` : "…")}
				</a>
			</div>
			{rows.map((row) => (
				<AgentLine
					current={row.row === current}
					href={links.href({ kind: "workspace", workspace: row.row }, { kind: "app", app: CodingApp })}
					key={row.row}
					place={placeOf(row)}
					row={row}
				/>
			))}
		</div>
	);
}
