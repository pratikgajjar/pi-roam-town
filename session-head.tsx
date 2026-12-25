// The head over an open session, as Sova's agent page has it: its moving piece, its name, its tag and its state.
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useLayoutEffect, useState } from "react";
import { type BlockState, tagOf } from "./blocks.ts";
import { Board } from "./blocks-view.tsx";
import { messages } from "./messages.ts";
import styles from "./shell.module.css";

/** The coding rail's end, where the head starts: people resize and fold the rail. */
function useRailEnd(): number | undefined {
	const [end, setEnd] = useState<number>();
	useLayoutEffect(() => {
		const rail = document.querySelector("[data-coding-sidebar]");
		if (rail === null) return;
		const measure = () => setEnd(rail.getBoundingClientRect().right);
		const observer = new ResizeObserver(measure);
		observer.observe(rail, { box: "border-box" });
		measure();
		return () => observer.disconnect();
	}, []);
	return end;
}

const READ = ["info", "activity"] as const;

export function SessionHead({ session, place }: { readonly session: WorkspaceId; readonly place: string | undefined }) {
	const { t } = useMessages(messages);
	const start = useRailEnd();
	const at = start === undefined ? undefined : { insetInlineStart: start };
	const hold = useWorkspace(session as SessionId, READ);
	if (hold.kind !== "ready") return <header className={styles.head} style={at} />;
	const { info, activity } = hold.held.data;
	const status = markOf({ ...activity, marks: {} });
	// The session is on screen, so an answer in it needs nothing more of the reader: only a failure does.
	const state: BlockState = status === "working" ? "working" : status === "failed" ? "needs" : "done";
	const reason = status === "failed" ? reasonOf({ ...activity, marks: {} })?.replaceAll("_", " ") : undefined;
	return (
		<header className={styles.head} data-sova-head="" style={at}>
			<Board cols={8} name={tagOf(session)} rows={4} state={state} unit={10} />
			<div className={styles.headText}>
				<div>
					<h1>{info.name}</h1>
					<code>{tagOf(session)}</code>
				</div>
				<div>
					<span className={styles.state} data-state={state}>
						{state === "working"
							? t("working").toLowerCase()
							: state === "needs"
								? t("failed")
								: t("done").toLowerCase()}
					</span>
					<span>
						{reason === undefined ? null : `${reason} · `}
						{place === undefined ? null : `${place} · `}
						<TimeAgo at={activity.touchedAt} />
					</span>
				</div>
			</div>
		</header>
	);
}
