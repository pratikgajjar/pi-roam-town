// The Agents board's lists: every session below a place, and the live ones (working, failed, or answered and not read).
import { anyOf, attention, marked, NO_TIME, unread } from "@earendil-works/pi-roam/v1";
import { ReadAt, SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { sovaPlugin } from "./plugin.ts";

/** The Agents board, an app of its own. */
export const AgentsApp = sovaPlugin.app("agents");

/** Sessions that ask something of the reader, are at work or were never opened, the newest activity first. */
export const LiveAgents = sovaPlugin.selection("live", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: anyOf(
		attention("working", "needs-you", "failed"),
		unread(ReadAt, SessionSummary.field("answeredAt")),
		marked(ReadAt, NO_TIME),
	),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** Every session the reader is in, the newest activity first. */
export const AllAgents = sovaPlugin.selection("all", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
