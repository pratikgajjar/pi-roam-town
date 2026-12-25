// The status marks as blocks, wherever Pi Roam draws one: a working agent's piece walks, an answer waiting for the
// reader is a blush block, a failure a deep one.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { SessionMarkProps } from "@earendil-works/pi-roam/v1/web/sessions";
import type { WorkingMarkProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useTick } from "./blocks-view.tsx";
import styles from "./marks.module.css";
import { messages } from "./messages.ts";

const CELLS = [0, 1, 2] as const;

/** Three blocks lit in turn while an agent works, at rest the same three, still. */
export function BlocksWorking({ working, className }: WorkingMarkProps) {
	const t = useTick(working);
	const lit = Math.floor(t / 3) % 3;
	return (
		<span aria-hidden="true" className={`${styles.working} ${className ?? ""}`}>
			{CELLS.map((cell) => (
				<i data-lit={working && cell === lit ? "" : undefined} data-on={working ? "" : undefined} key={cell} />
			))}
		</span>
	);
}

/** A session's status: nothing for an idle one. */
export function BlockMark({ status, reason }: SessionMarkProps) {
	const { t } = useMessages(messages);
	if (status === "idle") return null;
	if (status === "working")
		return (
			<span aria-label={t("working")} data-session-mark="working" role="img">
				<BlocksWorking working />
			</span>
		);
	const label =
		status === "failed" ? (reason === undefined ? t("failed") : `${t("failed")}: ${reason}`) : t("answered");
	return <span aria-label={label} className={styles.mark} data-session-mark={status} role="img" title={label} />;
}
