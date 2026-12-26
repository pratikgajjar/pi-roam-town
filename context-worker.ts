// Serves a session's context to its page: Durable's own view of the next request, so what is sent, never a fresh render.
import { type Context, type FacetHost, invalid, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ContextRead } from "./context-read.ts";
import { copyOf, countedOf, type Entry, piecesOf } from "./context-report.ts";

const START = 160;
const LONGEST = 400_000;

export function serveContext(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		ContextRead,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const open = async (key: ConversationKey, ctx: Context) => {
				const { durable } = (await until(harness, (found) => found !== undefined, ctx))!;
				const conversation = await durable.conversation(conversationId(key), ctx);
				if (conversation === undefined) throw invalid("args", `town: no conversation ${key} here`);
				return conversation;
			};
			const entriesOf = async (key: ConversationKey, ctx: Context): Promise<readonly Entry[]> => {
				const view = await (await open(key, ctx)).context(ctx);
				return view.entries.map((entry, at) => ({
					id: entry.id,
					kind: entry.kind,
					messages: view.contributions[at] ?? [],
				}));
			};
			return {
				report: async ({ conversation }, ctx) => {
					const entries = await entriesOf(conversation, ctx);
					const { compaction } = await (await open(conversation, ctx)).agent(ctx);
					return {
						counted: countedOf(entries),
						reserve: compaction?.enabled === false ? 0 : (compaction?.reserveTokens ?? 0),
						pieces: piecesOf(entries).map(({ text, ...piece }) => ({
							...piece,
							start: text
								.slice(0, START * 2)
								.replace(/\s+/g, " ")
								.trim()
								.slice(0, START),
						})),
					};
				},
				copy: async ({ conversation, kinds }, ctx) => copyOf(piecesOf(await entriesOf(conversation, ctx)), kinds),
				text: async ({ conversation, id }, ctx) =>
					piecesOf(await entriesOf(conversation, ctx))
						.find((piece) => piece.id === id)
						?.text.slice(0, LONGEST) ?? null,
			};
		},
		{ admit: admitBySessionAccess(ContextRead) },
	);
}
