// The sidebar on the pages that bring none (the board, Home, Plugins): the menu, New and the sessions, the newest first.
// The coding app's own rail takes its place there (shell.module.css).
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { AddIcon, homePath, useLinkHref, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useAllAgents } from "./agent-lists.ts";
import { messages } from "./messages.ts";
import { Nav } from "./nav.tsx";
import styles from "./shell.module.css";

const SHOWN = 40;

export function SideNav() {
	const { t } = useMessages(messages);
	const all = useAllAgents("side");
	const links = useLinks();
	const href = useLinkHref();
	const rows = all.kind === "ready" ? all.rows.slice(0, SHOWN) : [];
	return (
		<nav aria-label={t("views")} className={styles.side} data-sova-side="">
			<Nav />
			<a className={styles.session} href={href(homePath([], CodingApp))}>
				<AddIcon />
				<span>{t("newAgent")}</span>
			</a>
			{rows.map((row) => {
				const status = markOf(row);
				return (
					<a
						className={styles.session}
						href={links.href({ kind: "workspace", workspace: row.row }, { kind: "app", app: CodingApp })}
						key={row.row}
					>
						<span>{row.name}</span>
						{status === "idle" ? (
							<TimeAgo at={row.touchedAt} />
						) : (
							<SessionMark reason={reasonOf(row)} status={status} />
						)}
					</a>
				);
			})}
		</nav>
	);
}
