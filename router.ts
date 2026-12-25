// The router (`pratik.fogtown.router`): a model provider of its own, one in Pi, whose models are routes over the
// accounts signed in to Pi. Its setup is a person's; its holds and who served last come from the sessions' workers.
import {
	arr,
	EpochMs,
	editor,
	type IdOf,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";
import { messages } from "./messages.ts";
import { sovaPlugin } from "./plugin.ts";

/** An account's id: a model provider's thing. */
const Account = str({ max: 200 });
export const HoldValue = obj({ provider: Account, until: EpochMs, reason: oneOf("limit", "login", "busy") });
export const SetupValue = obj({ order: arr(Account), off: arr(Account) });
/** The account that served last, on any session; none yet. */
export const ServedValue = union([nul(), obj({ provider: Account, model: str({ max: 200 }), at: EpochMs })]);

/** Who served a conversation last: what its composer shows, and where its prompt cache is warm. */
export const ServingValue = obj({
	session: str({ max: 200 }),
	conversation: str({ max: 20 }),
	provider: Account,
	model: str({ max: 200 }),
	at: EpochMs,
});
export type Serving = Static<typeof ServingValue>;
/** What a subscription said of itself: as read at `readAt`; `error` is why the last try (`at`) read nothing. */
export const AccountValue = obj({
	provider: Account,
	email: union([str({ max: 200 }), nul()]),
	plan: union([str({ max: 200 }), nul()]),
	windows: arr(
		obj({
			label: str({ max: 200 }),
			used: num({ min: 0, max: 100 }),
			resetAt: union([EpochMs, nul()]),
			scope: union([str({ max: 200 }), nul()]),
		}),
	),
	readAt: union([EpochMs, nul()]),
	at: EpochMs,
	error: union([str({ max: 200 }), nul()]),
});
export type AccountReading = Static<typeof AccountValue>;

export const Router = sovaPlugin.thing("router", {
	implements: ModelProvider,
	version: 1,
	state: {
		setup: SetupValue,
		holds: arr(HoldValue),
		served: ServedValue,
		serving: arr(ServingValue),
		accounts: arr(AccountValue),
	},
	methods: {
		/** An account refused a request: held off until its time, on every session. */
		hold: method(HoldValue),
		/** An account served a request, of a conversation where the worker knows which. */
		serve: method(
			obj({
				provider: Account,
				model: str({ max: 200 }),
				session: opt(str({ max: 200 })),
				conversation: opt(str({ max: 20 })),
			}),
		),
		/** What a subscription said of itself. */
		tell: method(AccountValue),
		/** The accounts' order and those never used, as a person set them. */
		arrange: method(SetupValue),
		/** Ends an account's hold now: the next request asks it again. */
		askAgain: method(obj({ provider: Account })),
	},
	ticks: {
		// The workers' reports: an agent has no tool for them.
		report: {
			label: messages.message("tickReport"),
			for: "agents",
			gives: ["hold", "serve", "tell", "accounts"],
			atLeast: viewer,
		},
		order: {
			label: messages.message("tickArrange"),
			for: "people",
			// The emails too: not for everyone who may use the router.
			gives: ["arrange", "askAgain", "accounts"],
			atLeast: editor,
		},
	},
	input: obj({}),
	seed: { name: "auto", input: {} },
});
export type RouterId = IdOf<typeof Router>;

/** What its `info` names as its provider: no provider of pi-ai's. */
export const ROUTER_TYPE = "fogtown-router" as ProviderTypeId;
