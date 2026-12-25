// Reads what each Claude subscription says of itself, on a session's worker: its login is asked for as for a request
// and goes to the account's own address only. The router keeps the answer, so all sessions together ask every few minutes.
import { BACKGROUND_CONTEXT, epochNow, type Reference, reportError } from "@earendil-works/pi-roam/v1";
import type { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import type { InterfaceHeld } from "@earendil-works/pi-roam/v1/worker/harness";
import type { AccountReading, Router } from "./router.ts";
import { profileOf, windowsOf } from "./usage.ts";

type Account = InterfaceHeld<typeof ModelProvider>;
type RouterRef = Reference<(typeof Router)["contract"]>;

export const READ_EVERY_MS = 5 * 60_000;
const ANSWER_MS = 15_000;
const HOME = "https://api.anthropic.com";

/** Whether the account is a Claude subscription: an API key has no such limits. */
const isSubscription = ({ ref }: Account): boolean => {
	const { providerType, method, status } = ref.info.value;
	return String(providerType) === "anthropic" && method === "oauth" && status === "signedIn";
};

const reading = new Set<string>();

/** Reads the subscriptions whose last reading is old, and tells the router. */
export async function readUsage(router: RouterRef | undefined, accounts: readonly Account[]): Promise<void> {
	if (router === undefined) return;
	await Promise.all(
		accounts.filter(isSubscription).map(async (account) => {
			const id = String(account.thing);
			const last = router.accounts?.value?.find(({ provider }) => provider === id);
			if (reading.has(id) || (last !== undefined && epochNow() - last.at < READ_EVERY_MS)) return;
			reading.add(id);
			try {
				await router.tell?.(await read(account, last), BACKGROUND_CONTEXT);
			} catch (error) {
				reportError("fogtown: keeping an account's usage", error, BACKGROUND_CONTEXT);
			} finally {
				reading.delete(id);
			}
		}),
	);
}

async function read(account: Account, last: AccountReading | undefined): Promise<AccountReading> {
	const at = epochNow();
	// A failed reading keeps what was known, and says so.
	const kept = last ?? { provider: String(account.thing), email: null, plan: null, windows: [], readAt: null };
	try {
		const { auth } = (await account.ref.authorize?.({}, BACKGROUND_CONTEXT)) ?? {};
		if (auth?.apiKey === undefined) throw new Error("no login");
		const base = auth.baseUrl ?? HOME;
		const [usage, profile] = await Promise.all([
			ask(`${base}/api/oauth/usage`, auth.apiKey),
			ask(`${base}/api/oauth/profile`, auth.apiKey).catch(() => undefined),
		]);
		const { email, plan } = profile === undefined ? kept : profileOf(profile);
		const windows = windowsOf(usage).map((each) => ({ ...each, resetAt: each.resetAt as typeof at | null }));
		return { provider: kept.provider, email, plan, windows, readAt: at, at, error: null };
	} catch (error) {
		return { ...kept, at, error: error instanceof Refused ? error.message : "no answer" };
	}
}

/** An answer that is no reading; its text is ours, so it holds nothing of the login's. */
class Refused extends Error {}

async function ask(url: string, token: string): Promise<unknown> {
	const answer = await fetch(url, {
		headers: {
			authorization: `Bearer ${token}`,
			"anthropic-beta": "oauth-2025-04-20",
			"anthropic-version": "2023-06-01",
		},
		redirect: "error",
		signal: AbortSignal.timeout(ANSWER_MS),
	});
	if (!answer.ok) throw new Refused(`HTTP ${answer.status}`);
	return answer.json();
}
