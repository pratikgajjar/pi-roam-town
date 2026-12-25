// The router on the server: its models (each a route, defined like the model it routes to), a person's setup and the
// accounts' holds. It has no key: `authorize` answers an empty one, and the worker asks each account for its own.
import {
	type Api,
	arr,
	epochNow,
	type FacetHost,
	invalid,
	type Model,
	NO_TIME,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
	DEFAULT_PROMPT_CACHE,
	type ModelInfo,
	type ModelProviderInfo,
	PromptCache,
} from "@earendil-works/pi-roam/v1/providers";
import { loadProvider, thingServer } from "@earendil-works/pi-roam/v1/server";
import {
	type ModelDefinitionSource,
	ModelRows,
	modelDefinition,
	modelInfo,
	modelRows,
	setPromptCache,
} from "@earendil-works/pi-roam/v1/server/providers";
import { messages } from "./messages.ts";
import { sovaPlugin } from "./plugin.ts";
import {
	AccountValue,
	HoldValue,
	ROUTER_TYPE,
	Router,
	ServedValue,
	type Serving,
	ServingValue,
	SetupValue,
} from "./router.ts";
import { isRoute, ROUTES, type RouteId, withHold } from "./routes.ts";

const Setup = sovaPlugin.thingValue(Router, "setup", { version: 1, schema: SetupValue, empty: { order: [], off: [] } });
const Holds = sovaPlugin.thingValue(Router, "holds", { version: 1, schema: arr(HoldValue), empty: [] });
const Served = sovaPlugin.thingValue(Router, "served", { version: 1, schema: ServedValue, empty: null });
const ServingNow = sovaPlugin.thingValue(Router, "serving", { version: 1, schema: arr(ServingValue), empty: [] });
const Accounts = sovaPlugin.thingValue(Router, "accounts", { version: 1, schema: arr(AccountValue), empty: [] });
const Cache = sovaPlugin.thingValue(Router, "prompt-cache", {
	version: 1,
	schema: PromptCache,
	empty: DEFAULT_PROMPT_CACHE,
});

/** Conversations whose account is kept, the latest first. */
const KEPT = 100;
/** One account serving on writes `served` at most this often. */
const SERVED_EVERY_MS = 60_000;

let models: Promise<readonly Model<Api>[]> | undefined;
/**
 * The routes as models: each is its own model as pi-ai ships it, or the newest shipped of its line (an account's live
 * catalog may be ahead), under the route's id. What a request sends is the serving account's own definition.
 */
function routeModels(): Promise<readonly Model<Api>[]> {
	models ??= (async () => {
		const shipped = (await loadProvider("anthropic"))?.getModels() ?? [];
		return (Object.keys(ROUTES) as RouteId[]).flatMap((id) => {
			const { name, model, like } = ROUTES[id];
			const line = shipped.filter((each) => each.id.startsWith(like)).sort((a, b) => (a.id < b.id ? 1 : -1));
			const found = shipped.find((each) => each.id === model) ?? line[0];
			return found === undefined ? [] : [{ ...found, id, name }];
		});
	})();
	return models;
}

/** The routes' definitions, for the sessions' workers. */
export const ROUTER_DEFINITIONS: ModelDefinitionSource = {
	kind: Router.name,
	definition: async (_thing, model) => {
		const found = isRoute(model) ? (await routeModels()).find(({ id }) => id === model) : undefined;
		return found === undefined ? undefined : modelDefinition(found);
	},
};

/** The routes as the router's `models` list reads them: a list member reads another object's rows. */
const RouteRows = sovaPlugin.local("route-rows", { version: 1, params: {}, members: { rows: ModelRows } });

export function serveRouter(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(RouteRows, (_params, self) => {
		const rows = self.writable<ModelInfo[]>([]);
		self.open(
			async () => {
				rows.set((await routeModels()).map(modelInfo));
			},
			() => {},
		);
		return {
			rows: modelRows(
				self,
				self.derive([rows], ([now]) => now),
			),
		};
	});
	thingServer(host, Router, {
		values: [Setup, Holds, Served, ServingNow, Accounts, Cache],
		implement: ({ thing, self }) => {
			const setup = Setup.at(self, thing);
			const holds = Holds.at(self, thing);
			const served = Served.at(self, thing);
			const serving = ServingNow.at(self, thing);
			const accounts = Accounts.at(self, thing);
			const cache = Cache.at(self, thing);
			const routes = self.get(RouteRows, {});
			const never = self.writable({ kind: "none" as const });
			return {
				info: self.derive(
					[never],
					(): ModelProviderInfo => ({
						providerType: ROUTER_TYPE,
						providerName: "auto",
						method: "api_key",
						status: "signedIn",
						catalog: { kind: "listed" },
					}),
				),
				models: self.list("models", routes.rows).value,
				modelsRefreshedAt: self.derive([never], ([now]) => now),
				promptCache: cache.value,
				setup: setup.value,
				holds: holds.value,
				served: served.value,
				serving: serving.value,
				accounts: () => accounts.value,
				authorize: async () => ({ auth: {}, source: "fogtown" }),
				signInAgain: async () => {
					throw invalid("args", "fogtown: the router has no sign-in", { message: messages.message("noSignIn") });
				},
				refreshModels: async () => {
					throw invalid("args", "fogtown: the router has no catalog", { message: messages.message("noSignIn") });
				},
				setPromptCache: (change, ctx) => setPromptCache(cache, change, ctx),
				hold: (hold, ctx) => holds.update((now) => [...withHold(now, hold, epochNow())] as typeof now, ctx),
				askAgain: ({ provider }, ctx) =>
					holds.update((now) => now.filter((each) => each.provider !== provider), ctx),
				serve: async ({ provider, model, session, conversation }, ctx) => {
					const now = epochNow();
					if (session !== undefined && conversation !== undefined) {
						const its = (each: Serving) => each.session === session && each.conversation === conversation;
						const before = serving.value.value.find(its);
						if (before?.provider !== provider || before.model !== model || now - before.at >= SERVED_EVERY_MS)
							await serving.update(
								(all) =>
									[
										{ session, conversation, provider, model, at: now },
										...all.filter((each) => !its(each)),
									].slice(0, KEPT),
								ctx,
							);
					}
					const last = served.value.value;
					if (last?.provider === provider && last.model === model && now - (last.at ?? NO_TIME) < SERVED_EVERY_MS)
						return null;
					return served.update(() => ({ provider, model, at: now }), ctx);
				},
				tell: (reading, ctx) =>
					accounts.update((all) => [...all.filter((each) => each.provider !== reading.provider), reading], ctx),
				arrange: (next, ctx) => setup.update(() => next, ctx),
			};
		},
	});
}
