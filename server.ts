// The server side: the board's two lists, and the model router.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { ModelDefinitions } from "@earendil-works/pi-roam/v1/server/providers";
import { serveBrowser } from "./browser-server.ts";
import { AllAgents, LiveAgents } from "./contract.ts";
import { ROUTER_DEFINITIONS, serveRouter } from "./router-server.ts";

export default defineFacet((host, self) => {
	serveSelections(host, [LiveAgents, AllAgents]);
	serveRouter(host);
	serveBrowser(host);
	self.contribute(ModelDefinitions, [ROUTER_DEFINITIONS]);
});
