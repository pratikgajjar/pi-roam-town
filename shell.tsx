// Sova's frame around every page, for the page's life: the sky behind the bar, the sidebar where the page brings none,
// the head over an open session and the agent panel at the end. Each stands beside the main area, which keeps their
// room free (shell.module.css); a phone and a whole-page view get none of it.
import { Pi } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useNarrowViewport, usePageSlot, usePageView } from "@earendil-works/pi-roam/v1/web";
import { AgentPanel } from "./agent-panel.tsx";
import { SessionHead } from "./session-head.tsx";
import styles from "./shell.module.css";
import { SideNav } from "./side-nav.tsx";
import { Sky } from "./sky.tsx";
import { PanelShown } from "./slots.ts";
import { Pulse } from "./top-bar.tsx";

/** The session the coding app shows in its main area, with its place's name. */
function useOpenSession() {
	const page = usePageView();
	if (page.kind !== "app" || page.app.id !== CodingApp || page.focus?.kind !== "workspace") return undefined;
	const row = page.path.at(-1);
	if (row?.kind !== SessionWorkspace.name || page.piece[0] === "~settings") return undefined;
	const parent = page.path.at(-2);
	return { session: row.workspace, place: parent === undefined || parent.kind === Pi.name ? undefined : parent.name };
}

export function Shell() {
	const narrow = useNarrowViewport();
	const [panel] = usePageSlot(PanelShown);
	const open = useOpenSession();
	return (
		<>
			<Pulse />
			{narrow ? null : (
				<div className={styles.shell}>
					<Sky />
					<SideNav />
					{open === undefined ? null : (
						<SessionHead key={open.session} place={open.place} session={open.session} />
					)}
					{panel ? (
						<aside className={styles.rail} data-sova-rail="">
							<AgentPanel current={open?.session} />
						</aside>
					) : null}
				</div>
			)}
		</>
	);
}
