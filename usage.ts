// What a Claude subscription says of itself: who is signed in, its plan, and how much of each limit is used. Pure: the
// two answers' shapes (`/api/oauth/usage`, `/api/oauth/profile`), and which limit counts for a model.

/** One limit: `scope` names the only models it counts for (`"fable"`), `null` every model. */
export type Window = {
	readonly label: string;
	readonly used: number;
	readonly resetAt: number | null;
	readonly scope: string | null;
};
export type Profile = { readonly email: string | null; readonly plan: string | null };

const LABELS: Readonly<Record<string, string>> = { session: "5h", weekly_all: "7d", weekly_scoped: "7d" };
const NAMED = [
	["five_hour", "5h", null],
	["seven_day", "7d", null],
	["seven_day_opus", "7d", "opus"],
	["seven_day_sonnet", "7d", "sonnet"],
] as const;

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : {};
const text = (value: unknown): string | null =>
	typeof value === "string" && value !== "" ? value.slice(0, 200) : null;
const percent = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : undefined;
function time(value: unknown): number | null {
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isFinite(at) ? at : null;
}

/** The limits of a usage answer: its `limits` list, else the older named ones. One without a number is left out. */
export function windowsOf(body: unknown): readonly Window[] {
	const { limits, ...named } = fields(body);
	if (Array.isArray(limits) && limits.length > 0)
		return limits.slice(0, 12).flatMap((each) => {
			const limit = fields(each);
			const used = percent(limit.percent);
			if (used === undefined) return [];
			const kind = text(limit.kind) ?? "limit";
			const scope = text(fields(fields(limit.scope).model).display_name)?.toLowerCase() ?? null;
			return [{ label: LABELS[kind] ?? kind, used, resetAt: time(limit.resets_at), scope }];
		});
	return NAMED.flatMap(([key, label, scope]) => {
		const limit = fields(named[key]);
		const used = percent(limit.utilization);
		return used === undefined ? [] : [{ label, used, resetAt: time(limit.resets_at), scope }];
	});
}

export function profileOf(body: unknown): Profile {
	const { account, organization } = fields(body);
	const type = text(fields(organization).organization_type);
	return { email: text(fields(account).email), plan: type?.replace(/^claude_/, "").replaceAll("_", " ") ?? null };
}

/** The share left of a limit at `now`, in whole percent: all of it once its reset passed since it was read. */
export const leftOf = (window: Window, now: number): number =>
	window.resetAt !== null && window.resetAt <= now ? 100 : Math.floor(100 - window.used);

/** The limit that runs out first for `model`. */
export function tightest(windows: readonly Window[], model: string, now: number): Window | undefined {
	return windows
		.filter(({ scope }) => scope === null || model.includes(scope))
		.reduce<Window | undefined>(
			(least, each) => (least === undefined || leftOf(each, now) < leftOf(least, now) ? each : least),
			undefined,
		);
}
