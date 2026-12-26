// A session's own read of its context (`pratik.town.context`, on the session's worker), for who may configure it: the
// prompt holds the agents' instructions and files, more than a reader of the transcript sees.
import {
	arr,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	Session,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { KINDS } from "./context-report.ts";
import { sovaPlugin } from "./plugin.ts";

export const Report = obj({
	/** The last request's size by the provider's count; none before the first answer. */
	counted: union([int(), nul()]),
	/** Room kept free for the answer, where the session compacts by itself. */
	reserve: int(),
	pieces: arr(
		obj({ id: str(), kind: oneOf(...KINDS), label: str(), tokens: int(), at: union([num(), nul()]), start: str() }),
	),
});
export type Report = Static<typeof Report>;

export const ContextRead = sovaPlugin.remote("context", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: {},
	methods: {
		report: method(obj({ conversation: ConversationKey }), Report),
		/** Every piece of `kinds`, whole, under a heading each: to copy. */
		copy: method(obj({ conversation: ConversationKey, kinds: arr(oneOf(...KINDS)) }), str()),
		/** One piece's text; `null` once it left the context. */
		text: method(obj({ conversation: ConversationKey, id: str({ max: 500 }) }), union([str(), nul()])),
	},
	ticks: { configure: { gives: ["report", "copy", "text"] } },
});
