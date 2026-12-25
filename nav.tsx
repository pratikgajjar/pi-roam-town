// Sova's sidebar menu, Today, Places and System, each page with its piece: atop the coding rail, and in the sidebar the
// other pages get (side-nav.tsx).
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import {
	homePath,
	useLinkHref,
	useLinks,
	useMessages,
	usePageView,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { PluginsApp } from "@earendil-works/pi-roam/v1/web/chrome";
import type { CSSProperties, ReactNode } from "react";
import { useLiveAgents } from "./agent-lists.ts";
import { type Kind, PIECE_COLOR, PIECES } from "./blocks.ts";
import { Blocks } from "./blocks-view.tsx";
import { type BoardPage, segmentsOf } from "./board-route.ts";
import { AgentsApp } from "./contract.ts";
import { useInboxCount } from "./inbox.ts";
import { messages } from "./messages.ts";
import styles from "./nav.module.css";

const FILL = { x: "var(--nav-piece)" };
const INBOX_SEGMENT = "~inbox";
const SETTINGS_SEGMENT = "~settings";

/** Which page of the menu shows, by its key; none for a session or a place. */
function useShownPage(): string | undefined {
	const page = usePageView();
	if (page.kind !== "app") return undefined;
	const first = page.piece[0];
	switch (page.app.id) {
		case AgentsApp:
			return first === "~needs" ? "needs" : first === "~models" ? "models" : "agents";
		case HomeApp:
			return "home";
		case PluginsApp:
			return "plugins";
		case CodingApp:
			if (first === INBOX_SEGMENT) return "inbox";
			return first === SETTINGS_SEGMENT && page.path.length <= 1 ? "settings" : undefined;
		default:
			return undefined;
	}
}

const INFO = ["info"] as const;

function NavLink({
	href,
	piece,
	title,
	on,
	quiet = false,
	children,
}: {
	readonly href: string;
	readonly piece: Kind;
	readonly title: string;
	readonly on: boolean;
	readonly quiet?: boolean;
	readonly children?: ReactNode;
}) {
	return (
		<a
			aria-current={on ? "page" : undefined}
			className={styles.link}
			data-quiet={quiet ? "" : undefined}
			href={href}
			style={{ "--piece": PIECE_COLOR[piece] } as CSSProperties}
		>
			<span className={styles.piece}>
				<Blocks map={PIECES[piece]} palette={FILL} unit={quiet ? 5 : 6} />
			</span>
			<span className={styles.label}>{title}</span>
			{children}
		</a>
	);
}

function Count({ value, tone }: { readonly value: number; readonly tone: "need" | "work" }) {
	return value === 0 ? null : (
		<span className={styles.count} data-tone={tone}>
			{value}
		</span>
	);
}

/** The menu, ending in the heading of the sessions listed below it. */
export function Nav() {
	const { t } = useMessages(messages);
	const { needs, working } = useLiveAgents("nav");
	const inbox = useInboxCount();
	const shown = useShownPage();
	const href = useLinkHref();
	const links = useLinks();
	// Pi itself, by its own id: only a reader present there has its Settings.
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const root = pi.kind === "ready" && pi.held.data.info.present ? pi.held.data.info.workspace : undefined;
	const board = (page: BoardPage) => href(homePath(segmentsOf(page), AgentsApp));
	return (
		<div className={styles.nav} data-sova-nav="">
			<div className={styles.group}>{t("today")}</div>
			<NavLink href={board("needs")} on={shown === "needs"} piece="J" title={t("needsYou")}>
				<Count tone="need" value={needs + inbox} />
			</NavLink>
			<NavLink href={board("all")} on={shown === "agents"} piece="S" title={t("agents")}>
				<Count tone="work" value={working} />
			</NavLink>
			<NavLink href={href(homePath([INBOX_SEGMENT], CodingApp))} on={shown === "inbox"} piece="O" title={t("inbox")}>
				<Count tone="need" value={inbox} />
			</NavLink>
			<div className={styles.group}>{t("places")}</div>
			<NavLink href={href(homePath([], HomeApp))} on={shown === "home"} piece="L" title={t("home")} />
			<div className={styles.group}>{t("system")}</div>
			<NavLink href={board("models")} on={shown === "models"} piece="T" quiet title={t("models")} />
			<NavLink href={href(homePath([], PluginsApp))} on={shown === "plugins"} piece="S" quiet title={t("plugins")} />
			{root === undefined ? null : (
				<NavLink
					href={links.href(
						{ kind: "workspace", workspace: root },
						{ kind: "app", app: CodingApp, piece: [SETTINGS_SEGMENT] },
					)}
					on={shown === "settings"}
					piece="Z"
					quiet
					title={t("settings")}
				/>
			)}
			<div className={styles.group}>{t("sessions")}</div>
		</div>
	);
}
