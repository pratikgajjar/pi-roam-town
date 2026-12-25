// The router's rules: which account serves a request, and what a refusal means for the
// next one. Pure. An account is a model provider signed in to Pi Roam; nothing here knows how it signs in.

/** The router's models: each routes one model over every account that offers it. */
export const ROUTES = {
	default: { name: "Auto", model: "claude-opus-5-6", like: "claude-opus-5" },
	fable: { name: "Auto: Fable", model: "claude-fable-5-2", like: "claude-fable-5" },
} as const;
export type RouteId = keyof typeof ROUTES;
export const isRoute = (id: string): id is RouteId => Object.hasOwn(ROUTES, id);

/** Why an account is held off. */
export type HoldReason = "limit" | "login" | "busy";
export type Hold = { readonly provider: string; readonly until: number; readonly reason: HoldReason };

/** What the person set: the accounts they ordered, first first, and those the router never uses. */
export type Setup = { readonly order: readonly string[]; readonly off: readonly string[] };

const MINUTE = 60_000;
/** A refused account rests this long where the refusal doesn't say when it is back. */
const HOLD_MS: Record<HoldReason, number> = { limit: 15 * MINUTE, login: 60 * MINUTE, busy: MINUTE };
/** No refusal holds an account longer than a week, whatever it says. */
const LONGEST_MS = 7 * 24 * 60 * MINUTE;
/** A prompt cache lives an hour: a conversation stays on its account inside it, as a switch writes the cache anew. */
export const STICKY_MS = 55 * MINUTE;

/** The accounts in the order they are tried, the person's order first, then the others as Pi lists them. */
export function ordered(providers: readonly string[], setup: Setup): readonly string[] {
	const place = (provider: string) => {
		const at = setup.order.indexOf(provider);
		return at < 0 ? setup.order.length : at;
	};
	return providers.filter((each) => !setup.off.includes(each)).sort((a, b) => place(a) - place(b));
}

/** Whether `provider` is held off at `now`. */
export const heldAt = (holds: readonly Hold[], provider: string, now: number): Hold | undefined =>
	holds.find((hold) => hold.provider === provider && hold.until > now);

/** The account a conversation used last, and when. */
export type Last = { readonly provider: string; readonly at: number };

/**
 * The accounts to try for one request, best first: the conversation's own while its cache is warm, then the order;
 * none that is held off.
 */
export function candidates(
	providers: readonly string[],
	setup: Setup,
	holds: readonly Hold[],
	last: Last | undefined,
	now: number,
): readonly string[] {
	const usable = ordered(providers, setup).filter((each) => heldAt(holds, each, now) === undefined);
	const warm =
		last !== undefined && now - last.at < STICKY_MS ? usable.find((each) => each === last.provider) : undefined;
	return warm === undefined ? usable : [warm, ...usable.filter((each) => each !== warm)];
}

/** How long the refusal's own text asks to wait, where it says ("try again in 2h 5m", "retry after 30 seconds"). */
function waitIn(text: string): number | undefined {
	const said =
		/(?:try again|retry|resets?|available)[^.\d]{0,24}?(?:in|after)\s+((?:\d+(?:\.\d+)?\s*[a-z]+[\s,]*)+)/i.exec(
			text,
		);
	if (said?.[1] === undefined) return undefined;
	const units: Record<string, number> = { s: 1000, m: MINUTE, h: 60 * MINUTE, d: 24 * 60 * MINUTE };
	let total = 0;
	for (const [, count, unit] of said[1].matchAll(/(\d+(?:\.\d+)?)\s*(ms|milliseconds?|[smhd])[a-z]*/gi)) {
		const name = (unit ?? "").toLowerCase();
		total += Number(count) * (name.startsWith("ms") || name.startsWith("milli") ? 1 : (units[name] ?? 0));
	}
	return total > 0 ? total : undefined;
}

/**
 * What a failed answer says of its account: a hold (another account may serve the same request), or `undefined`: the
 * request's own fault (too long, invalid, refused for its content), which every account would answer alike.
 */
export function refusalOf(provider: string, error: string, now: number): Hold | undefined {
	const reason = reasonOf(error);
	if (reason === undefined) return undefined;
	const wait = Math.min(LONGEST_MS, waitIn(error) ?? HOLD_MS[reason]);
	return { provider, until: now + wait, reason };
}

function reasonOf(error: string): HoldReason | undefined {
	if (/usage polic|content (was|has been) flagged|safeguards|refus(al|ed to)/i.test(error)) return undefined;
	if (/too long|context (window|length)|maximum context|invalid_request|\b400\b|\b413\b/i.test(error))
		return undefined;
	if (
		/\b429\b|rate.?limit|quota|usage limit|limit reached|insufficient.{0,12}(credit|balance|funds)|credit balance|\b402\b/i.test(
			error,
		)
	)
		return "limit";
	if (
		/\b401\b|\b403\b|authenticat|unauthori[sz]ed|permission_error|invalid.{0,8}(api )?key|sign in|not signed in/i.test(
			error,
		)
	)
		return "login";
	if (
		/\b(500|502|503|504|529)\b|overloaded|unavailable|timed? ?out|econn|enotfound|network|fetch failed|socket|connection error/i.test(
			error,
		)
	)
		return "busy";
	return undefined;
}

/** `holds` with `hold` in place of its account's, those over dropped. */
export function withHold(holds: readonly Hold[], hold: Hold, now: number): readonly Hold[] {
	return [...holds.filter((each) => each.provider !== hold.provider && each.until > now), hold];
}

/** `order` with `provider` one place earlier, among `shown` (every account as the page lists them now). */
export function earlier(shown: readonly string[], provider: string): readonly string[] {
	const at = shown.indexOf(provider);
	if (at <= 0) return shown;
	const next = [...shown];
	next.splice(at, 1);
	next.splice(at - 1, 0, provider);
	return next;
}
