// The context view's token and its piece of the address: what fills the context, or what is put in unseen.
import { AppsIcon, type Command, plugin, type RouteShape } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { sovaPlugin } from "./plugin.ts";

export type ContextTab = "usage" | "injections";
export const ContextPane = plugin("pratik.town").sidePart<ContextTab>("context");
export const contextRoute: RouteShape<ContextTab> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: "usage", inner: [] };
		return segments.length === 1 && segments[0] === "injections" ? { value: "injections", inner: [] } : undefined;
	},
	format: (tab) => (tab === "usage" ? [] : [tab]),
};

export const OpenContext: Command = {
	id: sovaPlugin.id("open-context"),
	title: messages.message("openContext"),
	icon: AppsIcon,
};

/** The view `/context`, `/context usage` or `/context injections` asks for, where a message is just that. */
export function contextAsked(text: string): ContextTab | undefined {
	const asked = /^\/context(?:\s+(usage|injections))?\s*$/.exec(text);
	return asked === null ? undefined : asked[1] === "injections" ? "injections" : "usage";
}
