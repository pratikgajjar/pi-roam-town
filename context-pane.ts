// The context view's token, its command, and what in a message asks for it.
import { AppsIcon, type Command, plugin } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { sovaPlugin } from "./plugin.ts";

export const ContextPane = plugin("pratik.town").sidePart<undefined>("context");

export const OpenContext: Command = {
	id: sovaPlugin.id("open-context"),
	title: messages.message("openContext"),
	icon: AppsIcon,
};

/** Whether a message is the command and nothing else. */
export const asksContext = (text: string): boolean => /^\/context\s*$/.test(text);
