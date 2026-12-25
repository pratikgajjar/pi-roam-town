// In a session's composer: the account this conversation's next message goes to, and what is left of the limit it meets
// first. On Auto that is the router's own pick: who served last while it can, else the next in line, marked as next.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { homePath, useHeld, useLinkHref, useMessages, useThing, useWatch } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { segmentsOf } from "./board-route.ts";
import { AgentsApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { Router, type RouterId } from "./router.ts";
import { candidates, isRoute, ROUTES } from "./routes.ts";
import styles from "./serving-chip.module.css";
import { leftOf, tightest } from "./usage.ts";
import { useNow, useRouterThing } from "./use-router.ts";

type Session = NonNullable<ComposerButtonProps["where"]["session"]>;
const ROUTING = ["setup", "holds", "serving"] as const;
const MODEL = ["model"] as const;
/** Below this share left the chip warns. */
const LOW = 15;

export function ServingChip({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	const { workspace, thing } = useRouterThing();
	if (session === undefined || conversation === undefined || workspace === undefined || thing === undefined)
		return null;
	return <Chip conversation={conversation} session={session} thing={thing} workspace={workspace} />;
}

function Chip({
	session,
	conversation,
	workspace,
	thing,
}: {
	readonly session: Session;
	readonly conversation: ConversationKey;
	readonly workspace: WorkspaceId;
	readonly thing: RouterId;
}) {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	const router = useThing(Router, workspace, thing, ROUTING);
	const choice = useHeld(ConversationChoice, { session, conversation }, MODEL);
	const models = useSessionModels(session, "own");
	const held = router.kind === "ready" ? router.held : undefined;
	const readings = useWatch(held?.can.order?.accounts);
	const now = useNow(true);
	const chosen = choice.kind === "ready" ? choice.held.data.model : null;
	if (chosen === null || held === undefined || models.kind !== "ready") return null;
	const auto = String(chosen.provider) === String(thing);
	const picked = String(chosen.model);
	const model = auto && isRoute(picked) ? ROUTES[picked].model : picked;
	const { setup, holds, serving } = held.data;
	const last = serving.find((each) => each.session === session && each.conversation === conversation);
	const offering = models.rows.filter(
		(row) => String(row.provider) !== String(thing) && row.models.some((each) => each.model === model),
	);
	const provider = auto
		? candidates(
				offering.map((row) => String(row.provider)),
				setup,
				holds,
				last,
				now,
			)[0]
		: String(chosen.provider);
	const link = href(homePath(segmentsOf("models"), AgentsApp));
	if (provider === undefined)
		return (
			<a className={styles.chip} data-low="" data-sova-serving="" href={link}>
				<i />
				<b>{t("noneFree")}</b>
			</a>
		);
	const next = auto && last?.provider !== provider;
	const name = models.rows.find((row) => String(row.provider) === provider)?.name;
	const reading = readings?.find((each) => each.provider === provider);
	const least = reading === undefined ? undefined : tightest(reading.windows, model, now);
	const left = least === undefined ? undefined : leftOf(least, now);
	const who = reading?.email ?? name;
	if (who === undefined) return null;
	const all = reading?.windows.map((each) => {
		const label = each.scope === null ? each.label : `${each.label} ${each.scope}`;
		return `${label}: ${t("left", leftOf(each, now))}`;
	});
	return (
		<a
			className={styles.chip}
			data-low={left !== undefined && left < LOW ? "" : undefined}
			data-sova-serving={provider}
			href={link}
			title={[t(next ? "servedNext" : "servedBy", name ?? who), ...(all ?? [])].join("\n")}
		>
			<i />
			<span>{next ? t("nextUp", who) : who}</span>
			{least === undefined || left === undefined ? null : <b>{`${least.label} ${t("left", left)}`}</b>}
		</a>
	);
}
