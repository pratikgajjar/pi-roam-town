// The Agents board, Sova's Agents page: what needs the reader first, then what is working, then everything done.

import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	type AppProps,
	ErrorLine,
	homePath,
	useAction,
	useLinkHref,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import { AgentCard } from "./agent-card.tsx";
import { useAllAgents, useLiveAgents } from "./agent-lists.ts";
import styles from "./agents.module.css";
import { type AgentRow, type Filter, matches, stateOf } from "./agents.ts";
import type { BoardPage } from "./board-route.ts";
import { useInboxCount } from "./inbox.ts";
import { messages } from "./messages.ts";
import { ModelsPage } from "./models-page.tsx";
import { NeedsList, RequestsCard } from "./needs-list.tsx";
import { usePlaces } from "./places.ts";

const FILTERS = ["all", "needs", "working", "done"] as const;
const TITLES = { all: "all", needs: "needsYou", working: "working", done: "done" } as const;
const NOTHING = { all: "noLive", needs: "noneNeeds", working: "noneWorking", done: "noneDone" } as const;
const NONE: readonly AgentRow[] = [];

/** The app: the model router's page, or the board. */
export function SovaApp({ route }: AppProps<BoardPage>) {
	return route.value === "models" ? <ModelsPage /> : <AgentsBoard filter={route.value} show={route.replace} />;
}

function AgentsBoard({ filter, show }: { readonly filter: Filter; readonly show: (filter: Filter) => void }) {
	const { t } = useMessages(messages);
	const live = useLiveAgents("board");
	const inbox = useInboxCount();
	const needs = live.needs + inbox;
	const all = useAllAgents("board");
	const links = useLinks();
	const href = useLinkHref();
	const action = useAction();
	const [term, setTerm] = useState("");
	const allRows = all.kind === "ready" ? all.rows : NONE;
	// A live agent is in both lists: the board shows it once, among the live.
	const done = useMemo(() => allRows.filter((row) => stateOf(row) === "done"), [allRows]);
	const shownRows = useMemo(() => [...live.rows, ...done], [live.rows, done]);
	const placeOf = usePlaces(shownRows);
	const found = (row: AgentRow) => matches(row, placeOf(row), term);
	const shownLive = live.rows.filter((row) => (filter === "all" || stateOf(row) === filter) && found(row));
	const shownDone = done.filter(found);
	const moreDone = all.kind === "ready" && all.moreAfter;
	const moreLive = live.list.kind === "ready" && live.list.moreAfter;
	const atLeast = (count: number, more: boolean) => `${count}${more ? "+" : ""}`;
	const counts: Record<Filter, string> = {
		all: atLeast(live.needs + live.working + done.length, moreDone || moreLive),
		needs: atLeast(needs, moreLive),
		working: atLeast(live.working, moreLive),
		done: atLeast(done.length, moreDone),
	};
	const card = (row: AgentRow) => (
		<AgentCard
			href={links.href({ kind: "workspace", workspace: row.row }, { kind: "app", app: CodingApp })}
			key={row.row}
			place={placeOf(row)}
			row={row}
		/>
	);
	const failure = live.list.kind === "failed" ? live.list.error : all.kind === "failed" ? all.error : undefined;
	const refused = live.list.kind === "unavailable" || all.kind === "unavailable";
	const loading = live.list.kind === "loading" || all.kind === "loading";
	return (
		<div className={styles.board} data-sova-agents="">
			<header className={styles.head}>
				<div className={styles.titles}>
					<h1>{t(filter === "needs" ? "needsYou" : "agents")}</h1>
					<span>{t("meta", live.working, needs)}</span>
				</div>
				<div className={styles.tools}>
					<fieldset aria-label={t("agents")} className={styles.tabs}>
						{FILTERS.map((each) => (
							<button
								aria-pressed={filter === each}
								data-state={each}
								key={each}
								onClick={() => show(each)}
								type="button"
							>
								{each === "all" ? null : <i />}
								{t(TITLES[each])} <span>{counts[each]}</span>
							</button>
						))}
					</fieldset>
					<input
						aria-label={t("find")}
						onChange={(event) => setTerm(event.currentTarget.value)}
						placeholder={t("find")}
						type="search"
						value={term}
					/>
					<a className={styles.new} href={href(homePath([], CodingApp))}>
						+ {t("newAgent")}
					</a>
				</div>
			</header>
			<div className={styles.body}>
				<ErrorLine text={failure ?? action.error} />
				{refused ? <p>{t("unavailable")}</p> : null}
				{loading ? <p>{t("loading")}</p> : null}
				{(filter === "needs" || filter === "all") && inbox > 0 && term.trim() === "" ? (
					<RequestsCard count={inbox} />
				) : null}
				{filter === "done" || loading || refused ? null : shownLive.length === 0 ? (
					inbox > 0 && filter === "needs" ? null : (
						<p>{t(term.trim() === "" ? NOTHING[filter] : "noMatch")}</p>
					)
				) : filter === "needs" ? (
					<NeedsList placeOf={placeOf} rows={shownLive} />
				) : (
					<div className={styles.grid}>{shownLive.map(card)}</div>
				)}
				{(filter === "all" || filter === "done") && !loading && !refused ? (
					<section aria-label={t("done")}>
						<h2>
							<span>
								{t("done")} · {term.trim() === "" ? counts.done : shownDone.length}
							</span>
						</h2>
						{shownDone.length === 0 ? <p>{t(term.trim() === "" ? "noneDone" : "noMatch")}</p> : null}
						<div className={styles.grid}>{shownDone.map(card)}</div>
						{moreDone ? (
							<button
								className={styles.more}
								disabled={action.pending}
								onClick={() => action.run((ctx) => all.more(ctx))}
								type="button"
							>
								{t("more")}
							</button>
						) : null}
					</section>
				) : null}
			</div>
		</div>
	);
}
