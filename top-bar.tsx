// Sova's top bar in Pi Roam's own (`TitleBarView` keeps the folding, the statuses and the host's room): the pirate, the
// pulse, then ⌘K, day or night, the agent panel and the person.
import {
	type Command,
	homePath,
	useAction,
	useCommand,
	useLinkHref,
	useMe,
	useMessages,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, Theme, TitleBarItem, type TitleBarViewProps } from "@earendil-works/pi-roam/v1/web/chrome";
import { CommandMenuButton } from "@earendil-works/pi-roam/v1/web/commands";
import { useModalRouteHref } from "@earendil-works/pi-roam/v1/web/kit";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useSyncExternalStore } from "react";
import { useLiveAgents } from "./agent-lists.ts";
import { Blocks, useTick } from "./blocks-view.tsx";
import { segmentsOf } from "./board-route.ts";
import { AgentsApp } from "./contract.ts";
import { useInboxCount } from "./inbox.ts";
import { messages } from "./messages.ts";
import { sovaPlugin } from "./plugin.ts";
import styles from "./shell.module.css";
import { PanelShown } from "./slots.ts";

const PIRATE = [
	"...2222...",
	"..266662..",
	"2222222222",
	".kk7777kk.",
	".k777777k.",
	".77k77k77.",
	".76777777.",
	".7kwwwwk7.",
	"..777777..",
	".66677666.",
];
const PIRATE_SHUT = PIRATE.map((row, index) => (index === 5 ? ".77777777." : row));
const PIRATE_PALETTE = {
	2: "var(--sova-butter)",
	6: "var(--sova-blush)",
	7: "var(--sova-peach)",
	k: "#2f3a45",
	w: "#f8f7f3",
};
const SUN = ["2.2.2", ".222.", "22222", ".222.", "2.2.2"];
const MOON = [".222..", "22....", "22....", "22....", "222..2", ".2222."];
const LIGHT = { 2: "var(--sova-butter)" };

export const NightCommand: Command = {
	id: sovaPlugin.id("night"),
	title: messages.message("night"),
	keys: ["n"],
};
export const PanelCommand: Command = {
	id: sovaPlugin.id("panel"),
	title: messages.message("panelToggle"),
	keys: ["]"],
};

/** The pirate, a link to what needs the reader; he blinks now and then. */
function Pirate() {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	const shut = useTick() % 40 >= 38;
	return (
		<a aria-label={t("needsYou")} className={styles.pirate} href={href(homePath(segmentsOf("needs"), AgentsApp))}>
			<Blocks map={shut ? PIRATE_SHUT : PIRATE} palette={PIRATE_PALETTE} unit={4} />
		</a>
	);
}

const darkDevice = () => matchMedia("(prefers-color-scheme: dark)");
function watchDevice(listener: () => void): () => void {
	const query = darkDevice();
	query.addEventListener("change", listener);
	return () => query.removeEventListener("change", listener);
}

/** Whether it is night, and the switch: the person's own theme preference, on all their pages. */
function useNight(): readonly [boolean, () => void] {
	const [theme, setTheme] = usePreference(Theme);
	const device = useSyncExternalStore(watchDevice, () => darkDevice().matches);
	const action = useAction();
	const night = theme === "system" ? device : theme === "dark";
	return [night, () => void action.run((ctx) => setTheme(night ? "light" : "dark", ctx))];
}

function End() {
	const { t } = useMessages(messages);
	const [night, toggleNight] = useNight();
	const [panel, setPanel] = usePageSlot(PanelShown);
	const me = useMe();
	const modal = useModalRouteHref();
	useCommand(NightCommand, toggleNight);
	useCommand(PanelCommand, () => setPanel((shown) => !shown));
	const name = me?.kind === "person" ? me.name : undefined;
	return (
		<div className={styles.end}>
			<span className={styles.keys}>
				<CommandMenuButton tipSide="bottom">⌘K</CommandMenuButton>
			</span>
			<button
				aria-label={t("night")}
				aria-pressed={night}
				onClick={toggleNight}
				title={`${t("night")} (n)`}
				type="button"
			>
				<Blocks map={night ? MOON : SUN} palette={LIGHT} unit={4} />
			</button>
			<button
				aria-label={t("panelToggle")}
				aria-pressed={panel}
				className={styles.panelButton}
				onClick={() => setPanel(!panel)}
				title={`${t("panelToggle")} (])`}
				type="button"
			>
				<svg aria-hidden="true" fill="currentColor" height="16" viewBox="0 0 16 16" width="16">
					<path d="M2 3h12v10H2zM10.5 4.5v7h2v-7z" fillRule="evenodd" />
				</svg>
			</button>
			{name === undefined ? null : (
				<a aria-label={t("account", name)} className={styles.me} href={modal(MeModalRoute)} title={name}>
					{name.trim().charAt(0).toUpperCase()}
				</a>
			)}
		</div>
	);
}

/** The bar: Pi Roam's own with the pirate at its start and Sova's controls at its end; a phone keeps its account. */
export function TopBar(model: TitleBarViewProps) {
	const { BuiltIn } = model;
	if (model.form === "phone") return <BuiltIn {...model} home={model.home === null ? null : <Pirate />} />;
	// A desktop names no page in the bar: the menu marks it and the head over a session names it.
	return <BuiltIn {...model} account={<End />} home={<Pirate />} title={null} />;
}

/** A bay block per working agent (up to four), lit in turn, and a blush one when something needs the reader. */
function Strip({ working, needs }: { readonly working: number; readonly needs: number }) {
	const count = Math.min(4, working);
	const t = useTick(count > 0);
	const lit = count === 0 ? -1 : Math.floor(t / 3) % count;
	return (
		<span aria-hidden="true" className={styles.strip}>
			{Array.from({ length: count }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: identical blocks, told apart by their place alone.
				<i data-lit={index === lit ? "" : undefined} key={index} />
			))}
			{needs > 0 ? <i data-needs="" /> : null}
			{count === 0 && needs === 0 ? <i data-idle="" /> : null}
		</span>
	);
}

/** The pulse on every page's bar, a link to the board. */
export function Pulse() {
	const { t } = useMessages(messages);
	const { working, needs: agents } = useLiveAgents("pulse");
	const needs = agents + useInboxCount();
	const href = useLinkHref();
	const narrow = useNarrowViewport();
	return (
		<TitleBarItem id={sovaPlugin.id("pulse")}>
			<a
				aria-label={`${t("agents")}: ${t("meta", working, needs)}`}
				className={styles.pulse}
				data-sova-pulse=""
				href={href(homePath([], AgentsApp))}
			>
				<Strip needs={needs} working={working} />
				{narrow ? null : (
					<span>
						<b>{working > 0 ? t("busy") : t("idle")}</b>
						{working > 0 ? ` · ${t("agentCount", working)}` : ""}
						{needs > 0 ? <em> · {t("needCount", needs)}</em> : null}
					</span>
				)}
			</a>
		</TitleBarItem>
	);
}
