// Models, Sova's page for the auto routes: which account serves next, which is held off and until when, and their order.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages, useThing, useWatch } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { CSSProperties } from "react";
import board from "./agents.module.css";
import { messages } from "./messages.ts";
import styles from "./models-page.module.css";
import { type AccountReading, Router, type RouterId } from "./router.ts";
import { candidates, earlier, type HoldReason, heldAt, ordered, ROUTES, type RouteId } from "./routes.ts";
import { leftOf } from "./usage.ts";
import { useNow, useRouterThing } from "./use-router.ts";

const READ = ["setup", "holds", "served"] as const;
const HELD = { limit: "heldLimit", login: "heldLogin", busy: "heldBusy" } as const satisfies Record<HoldReason, string>;
const ROUTE_IDS = Object.keys(ROUTES) as RouteId[];

export function ModelsPage() {
	const { t } = useMessages(messages);
	const { workspace, thing } = useRouterThing();
	return (
		<div className={board.board} data-sova-models="">
			<header className={board.head}>
				<div className={board.titles}>
					<h1>{t("models")}</h1>
					<span>{ROUTE_IDS.map((id) => `auto/${id}`).join(" · ")}</span>
				</div>
			</header>
			<div className={board.body}>
				{workspace === undefined || thing === undefined ? (
					<p>{t("loading")}</p>
				) : (
					<Accounts thing={thing} workspace={workspace} />
				)}
			</div>
		</div>
	);
}

/** "2h 5m", "4m", "30s". */
function span(ms: number): string {
	const seconds = Math.max(1, Math.ceil(ms / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.ceil(seconds / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	return hours < 24 ? `${hours}h ${minutes % 60}m` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function Accounts({ workspace, thing }: { readonly workspace: WorkspaceId; readonly thing: RouterId }) {
	const { t } = useMessages(messages);
	const hold = useThing(Router, workspace, thing, READ);
	const models = useSessionModels(workspace, "new");
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const readings = useWatch(hold.kind === "ready" ? hold.held.can.order?.accounts : undefined);
	const ticking = useNow(true);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (models.kind === "failed") return <ErrorLine text={models.error} />;
	if (hold.kind === "unavailable" || models.kind === "unavailable") return <p>{t("unavailable")}</p>;
	if (hold.kind !== "ready" || models.kind !== "ready") return <p>{t("loading")}</p>;
	const { setup, holds, served } = hold.held.data;
	const edit = hold.held.can.order;
	const accounts = models.rows.filter((row) => (row.provider as string) !== (thing as string));
	if (accounts.length === 0) return <p>{t("noAccounts")}</p>;
	const byId = new Map(accounts.map((row) => [String(row.provider), row]));
	const offers = (id: string, route: RouteId) =>
		byId.get(id)?.models.some(({ model }) => model === ROUTES[route].model) === true;
	const ids = [...byId.keys()];
	// Every account in its place, those turned off too.
	const shown = ordered(ids, { ...setup, off: [] });
	const nextOf = (route: RouteId) =>
		candidates(
			ids.filter((id) => offers(id, route)),
			setup,
			holds,
			undefined,
			ticking,
		)[0];
	return (
		<>
			<p>{t("routerLine")}</p>
			<ErrorLine text={action.error} />
			<h2>
				<span>{t("routes")}</span>
			</h2>
			<div className={styles.routes}>
				{ROUTE_IDS.map((route) => {
					const next = nextOf(route);
					return (
						<div className={styles.route} data-sova-route={route} key={route}>
							<b>auto/{route}</b>
							<code>{ROUTES[route].model}</code>
							<span data-none={next === undefined ? "" : undefined}>
								{next === undefined ? t("unavailable") : `→ ${byId.get(next)?.name}`}
							</span>
						</div>
					);
				})}
			</div>
			<h2>
				<span>{t("accounts")}</span>
			</h2>
			<ol className={styles.accounts}>
				{shown.map((id, index) => {
					const row = byId.get(id);
					const off = setup.off.includes(id);
					const held = off ? undefined : heldAt(holds, id, ticking);
					const reading = readings?.find(({ provider }) => provider === id);
					const offered = ROUTE_IDS.filter((route) => offers(id, route));
					const serves = nextOf("default") === id;
					const state = off ? "off" : held === undefined ? (serves ? "serves" : "ready") : "held";
					return (
						<li className={styles.account} data-sova-account={row?.name} data-state={state} key={id}>
							<span className={styles.place}>{index + 1}</span>
							<div className={styles.text}>
								<b>{row?.name}</b>
								{reading?.email == null ? null : (
									<span data-sova-email="">
										{reading.email}
										{reading.plan === null ? "" : ` · ${reading.plan}`}
									</span>
								)}
								<span>
									{offered.length === 0
										? t("offersNone")
										: t("offers", offered.map((route) => `auto/${route}`).join(", "))}
									{served?.provider === id ? ` · ${t("lastServed")}` : ""}
								</span>
							</div>
							<span className={styles.chip}>
								{held === undefined
									? t(off ? "off" : serves ? "serves" : "ready")
									: `${t(HELD[held.reason])} · ${t("backIn", span(held.until - ticking))}`}
							</span>
							{edit === undefined ? null : (
								<div className={styles.acts}>
									{held === undefined ? null : (
										<button
											onClick={() => action.run((ctx) => edit.askAgain({ provider: id }, ctx))}
											type="button"
										>
											{t("tryNow")}
										</button>
									)}
									<button
										aria-label={`${t("moveUp")}: ${row?.name}`}
										disabled={index === 0}
										onClick={() =>
											action.run((ctx) =>
												edit.arrange({ order: [...earlier(shown, id)], off: [...setup.off] }, ctx),
											)
										}
										title={t("moveUp")}
										type="button"
									>
										↑
									</button>
									<button
										aria-label={`${t(off ? "turnOn" : "turnOff")}: ${row?.name}`}
										onClick={() =>
											action.run((ctx) =>
												edit.arrange(
													{
														order: [...shown],
														off: off ? setup.off.filter((each) => each !== id) : [...setup.off, id],
													},
													ctx,
												),
											)
										}
										type="button"
									>
										{t(off ? "turnOn" : "turnOff")}
									</button>
								</div>
							)}
							{reading === undefined ? null : <Usage now={ticking} reading={reading} />}
						</li>
					);
				})}
			</ol>
			<p>{t("stickyLine")}</p>
		</>
	);
}

/** A subscription's limits, each with what is left and when it is whole again. */
function Usage({ reading, now }: { readonly reading: AccountReading; readonly now: number }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.usage} data-sova-usage="">
			{reading.windows.map((each) => {
				const left = leftOf(each, now);
				return (
					<div
						className={styles.limit}
						data-low={left < 15 ? "" : undefined}
						key={`${each.label} ${each.scope}`}
						style={{ "--left": `${left}%` } as CSSProperties}
					>
						<div>
							<span>{each.scope === null ? each.label : `${each.label} ${each.scope}`}</span>
							<b>{t("left", left)}</b>
						</div>
						<i />
						{each.resetAt === null || each.resetAt <= now ? null : (
							<span>{t("resetsIn", span(each.resetAt - now))}</span>
						)}
					</div>
				);
			})}
			<span className={styles.note}>
				{[
					...(reading.readAt === null ? [] : [t("readAgo", span(now - reading.readAt))]),
					...(reading.error === null ? [] : [t("unread", reading.error)]),
				].join(" · ")}
			</span>
		</div>
	);
}
