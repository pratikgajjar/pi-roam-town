// The worker side: the model router's requests, over the accounts the session's agents may use.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { GenerationTask, hook, ProviderDoc } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { browserTools } from "./browser-tools.ts";
import { serveContext } from "./context-worker.ts";
import { Router } from "./router.ts";
import { RouterRequests } from "./router-worker.ts";

export default defineFacet((host, self) => {
	serveContext(host);
	browserTools(self);
	const requests = new RouterRequests();
	thingHarness(self, Router, (things) => {
		requests.holdRouter(things.at(-1)?.ref);
		return {
			hooks: [
				hook(GenerationTask, {
					// The router gets a request under its provider-facing id alone: which conversation that is, from here.
					beforeRequest: async (_request, api, context) => {
						const provider = await api.snapshot(ProviderDoc, api.conversationId, context);
						if (provider !== undefined) requests.names(provider.sessionId, conversationKey(api.conversationId));
						return undefined;
					},
				}),
			],
		};
	});
	thingHarness(self, ModelProvider, (things, objects) => {
		requests.holdAccounts(things.filter((each) => each.kind !== Router.name && each.granted.has("use")));
		return { effect: async (_harness, context) => requests.attach(objects, context) };
	});
	self.contribute(ModelProviderCode, [{ kind: Router.name, load: async () => requests.provider() }]);
});
