// The page's side of the look: Sova's tokens over Pi Roam's, the marks as blocks, the Agents board, the pulse in the
// title bar, "Agents" atop the coding rail and the agent panel beside a session.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AppsIcon,
	appView,
	Components,
	command,
	componentOf,
	PublicIcon,
	pageHold,
	Recommended,
	thingPage,
} from "@earendil-works/pi-roam/v1/web";
import { HostNeedsSeparateBar, TitleBarView } from "@earendil-works/pi-roam/v1/web/chrome";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { composerPart, SessionParts, sidePart, WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { AgentPanelView } from "./agent-panel.tsx";
import { SovaApp } from "./agents-app.tsx";
import { ContextCommand, ContextCommands, ContextSource } from "./context-command.tsx";
import { ContextPane, contextRoute, OpenContext } from "./context-pane.ts";
import { ContextView } from "./context-view.tsx";
import { AgentsApp } from "./contract.ts";
import "./look.module.css";
import { boardRoute } from "./board-route.ts";
import { Browser, BrowserView } from "./browser.ts";
import { BROWSER_READ, BrowserScreen } from "./browser-view.tsx";
import { BlockMark, BlocksWorking } from "./marks.tsx";
import { messages } from "./messages.ts";
import { Nav } from "./nav.tsx";
import { sovaPlugin } from "./plugin.ts";
import { Router } from "./router.ts";
import { ServingChip } from "./serving-chip.tsx";
import { Shell } from "./shell.tsx";
import { AgentsSide } from "./side.ts";
import { NightCommand, PanelCommand, TopBar } from "./top-bar.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, {
		id: AgentsApp,
		title: messages.message("agents"),
		icon: AppsIcon,
		component: SovaApp,
		route: boardRoute,
	});
	self.contribute(Components, [
		componentOf(TitleBarView, TopBar, { replaces: true }),
		componentOf(SessionMark, BlockMark, { replaces: true }),
		componentOf(WorkingMark, BlocksWorking, { replaces: true }),
	]);
	self.contribute(CodingRailSections, [{ slot: "body", part: sovaPlugin.id("nav"), order: 5, component: Nav }]);
	self.contribute(SessionParts, [
		sidePart({
			token: ContextPane,
			title: messages.message("context"),
			icon: AppsIcon,
			component: ContextView,
			route: contextRoute,
			commands: ContextCommands,
		}),
		sidePart({ token: AgentsSide, title: messages.message("agentPanel"), icon: AppsIcon, component: AgentPanelView }),
	]);
	// The bar stands over every page, the coding app's too, as Sova's does.
	self.contribute(HostNeedsSeparateBar, true);
	composerPart(self, { slot: "footer", part: sovaPlugin.id("serving"), component: ServingChip });
	composerPart(self, { slot: "footer", part: sovaPlugin.id("context-command"), component: ContextCommand });
	composerPart(self, {
		slot: "suggestions",
		part: sovaPlugin.id("context-list"),
		trigger: { character: "/", position: "start" },
		completes: { kind: "text", title: messages.message("contextCommands"), source: ContextSource },
	});
	command(self, OpenContext);
	command(self, NightCommand);
	command(self, PanelCommand);
	pageHold(self, Shell);
	thingPage(self, Browser, {
		title: messages.message("browser"),
		icon: PublicIcon,
		views: [
			{
				id: BrowserView,
				title: messages.message("browser"),
				area: "main",
				component: BrowserScreen,
				read: BROWSER_READ,
			},
		],
	});
	// "+ New" in a session offers one.
	self.contribute(Recommended, [{ place: SessionWorkspace, kinds: [Browser] }]);
	// The router is configuration, as every model provider is: its page is the app's Models.
	thingPage(self, Router, { title: messages.message("router"), icon: AppsIcon, views: [], configuration: true });
});
