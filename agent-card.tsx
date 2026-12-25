// One agent as a card: a bar in its state's colour, its piece, its name, where it is, its tag and its status.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { memo } from "react";
import styles from "./agents.module.css";
import { type AgentRow, failureOf, stateOf } from "./agents.ts";
import { type BlockState, tagOf } from "./blocks.ts";
import { Board } from "./blocks-view.tsx";
import { messages } from "./messages.ts";

export type AgentProps = { readonly row: AgentRow; readonly place: string | undefined; readonly href: string };

/** The state in words, a failure and an unread answer apart. */
function useStatus(row: AgentRow): {
	readonly state: BlockState;
	readonly words: string;
	readonly detail: string | undefined;
} {
	const { t } = useMessages(messages);
	const state = stateOf(row);
	if (state === "working") return { state, words: t("working").toLowerCase(), detail: undefined };
	if (state === "done") return { state, words: t("done").toLowerCase(), detail: undefined };
	const { failed, reason } = failureOf(row);
	return {
		state,
		words: failed ? t("failed") : t("answered"),
		detail: failed ? reason?.replaceAll("_", " ") : undefined,
	};
}

/** The board's card. */
export const AgentCard = memo(function AgentCard({ row, place, href }: AgentProps) {
	const { state, words, detail } = useStatus(row);
	return (
		<a className={styles.card} data-state={state} href={href}>
			<span className={styles.piece}>
				<Board cols={5} name={tagOf(row.row)} rows={4} state={state} unit={12} />
			</span>
			<span className={styles.text}>
				<span className={styles.name}>{row.name}</span>
				{place === undefined ? null : <span className={styles.place}>{place}</span>}
				{detail === undefined ? null : <span className={styles.detail}>{detail}</span>}
			</span>
			<span className={styles.foot}>
				<span>{tagOf(row.row)}</span>
				<span className={styles.chip}>
					{words} <TimeAgo at={row.touchedAt} />
				</span>
			</span>
		</a>
	);
});

/** The agent panel's row. */
export const AgentLine = memo(function AgentLine({
	row,
	place,
	href,
	current,
}: AgentProps & { readonly current: boolean }) {
	const { state, words, detail } = useStatus(row);
	return (
		<a aria-current={current ? "page" : undefined} className={styles.line} data-state={state} href={href}>
			<Board cols={6} name={tagOf(row.row)} rows={4} state={state} unit={9} />
			<span className={styles.lineText}>
				<b>{row.name}</b>
				<span>
					<em>{words}</em>
					{place === undefined ? null : ` · ${place}`}
				</span>
				<code>
					{detail === undefined ? tagOf(row.row) : detail} · <TimeAgo at={row.touchedAt} />
				</code>
			</span>
		</a>
	);
});
