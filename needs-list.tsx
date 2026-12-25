// Needs you, as Sova's first page has it: one wide card per session that waits on the reader.
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { homePath, useLinkHref, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import styles from "./agents.module.css";
import { type AgentRow, failureOf } from "./agents.ts";
import { tagOf } from "./blocks.ts";
import { messages } from "./messages.ts";

/** The blush bar at a card's start. */
function Bar() {
	return (
		<span aria-hidden="true" className={styles.needBar}>
			<i />
			<i />
			<i />
			<i />
		</span>
	);
}

/** The requests in Pi's Inbox, one card for all of them: they are answered there. */
export function RequestsCard({ count }: { readonly count: number }) {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	return (
		<article className={styles.need} data-sova-requests={count}>
			<Bar />
			<div className={styles.needText}>
				<div>
					<span data-tone="need">{t("request")}</span>
				</div>
				<h2>{t("requests", count)}</h2>
				<p>{t("requestsLine")}</p>
				<a href={href(homePath(["~inbox"], CodingApp))}>{t("review")}</a>
			</div>
		</article>
	);
}

export function NeedsList({
	rows,
	placeOf,
}: {
	readonly rows: readonly AgentRow[];
	readonly placeOf: (row: AgentRow) => string | undefined;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<div className={styles.needs}>
			{rows.map((row) => {
				const { failed, reason } = failureOf(row);
				const place = placeOf(row);
				return (
					<article className={styles.need} key={row.row}>
						<Bar />
						<div className={styles.needText}>
							<div>
								<span data-tone="need">{failed ? t("failed") : t("answered")}</span>
								<span>
									{tagOf(row.row)} · <TimeAgo at={row.touchedAt} />
								</span>
								{place === undefined ? null : <span>{place}</span>}
							</div>
							<h2>{row.name}</h2>
							<p>{failed ? (reason?.replaceAll("_", " ") ?? t("stopped")) : t("readAnswer")}</p>
							<a href={links.href({ kind: "workspace", workspace: row.row }, { kind: "app", app: CodingApp })}>
								{t("open")}
							</a>
						</div>
					</article>
				);
			})}
		</div>
	);
}
