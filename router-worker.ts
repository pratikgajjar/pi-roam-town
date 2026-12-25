// The router on a session's worker. A request of a route is made of the first account that can serve it: that account's
// own definition of the model, its own auth asked for this request, and pi-ai's request code for it, so its answers,
// their signatures and their cost are the account's. A refusal before any content holds the account off for every
// session (the router's `hold`) and the next account gets the same request. An answer that breaks off after content fails
// as it is; its account is held off too, so the agent's own retry goes to the next.
import {
	type Api,
	BACKGROUND_CONTEXT,
	type Context,
	epochNow,
	type Model,
	PluginError,
	type Provider,
	type Reference,
	reportError,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type ModelId, type ModelProvider, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	type AssistantMessage,
	type AssistantMessageEvent,
	type AssistantMessageEventStream,
	anthropicMessagesApi,
	createAssistantMessageEventStream,
	googleGenerativeAIApi,
	hold,
	lazyStream,
	loadProvider,
	mergeHeaders,
	mistralConversationsApi,
	openAICompletionsApi,
	openAIResponsesApi,
	type ProviderStreams,
	type SimpleStreamOptions,
} from "@earendil-works/pi-roam/v1/worker";
import type { InterfaceHeld, SessionObjects } from "@earendil-works/pi-roam/v1/worker/harness";
import { ROUTER_TYPE, type Router } from "./router.ts";
import { candidates, heldAt, isRoute, type Last, ordered, ROUTES, refusalOf } from "./routes.ts";
import { READ_EVERY_MS, readUsage } from "./usage-worker.ts";

type Account = InterfaceHeld<typeof ModelProvider>;
type RouterRef = Reference<(typeof Router)["contract"]>;

const APIS: Readonly<Record<string, () => ProviderStreams>> = {
	"anthropic-messages": anthropicMessagesApi,
	"openai-completions": openAICompletionsApi,
	"openai-responses": openAIResponsesApi,
	"google-generative-ai": googleGenerativeAIApi,
	"mistral-conversations": mistralConversationsApi,
};
/** How long one account gets to answer its definition and its auth. */
const ASK_MS = 20_000;
/** Conversations remembered for their warm account. */
const REMEMBERED = 200;

/** One session worker's router: what it holds now, and the requests it makes. */
export class RouterRequests {
	#router: RouterRef | undefined;
	#accounts: readonly Account[] = [];
	#models: Reference<typeof SessionModels> | undefined;
	readonly #last = new Map<string, Last>();
	/** The conversation of each provider-facing session id, as the generation hook tells it. */
	readonly #conversations = new Map<string, string>();
	#session: string | undefined;

	/** The router itself, as the agents hold it. */
	holdRouter(router: RouterRef | undefined): void {
		this.#router = router;
	}

	/** The accounts the session's agents may use, nearest last. */
	holdAccounts(accounts: readonly Account[]): void {
		this.#accounts = accounts;
	}

	/** Requests under `id` are conversation `conversation`'s. */
	names(id: string, conversation: string): void {
		this.#conversations.set(id, conversation);
	}

	/** Holds the session's model definitions until `context` ends, and keeps the subscriptions' readings fresh. */
	attach(objects: SessionObjects, context: Context): void {
		const held = hold(SessionModels, { workspace: objects.here.info.value.workspace, agents: "own" }, context);
		this.#models = held;
		this.#session = objects.here.info.value.workspace;
		const read = () => void readUsage(this.#router, this.#accounts);
		// Not all at once where many workers start together: the first one's reading does for the others.
		const first = setTimeout(read, 1_000 + Math.random() * 4_000);
		const again = setInterval(read, READ_EVERY_MS);
		context.abortSignal?.addEventListener("abort", () => {
			clearTimeout(first);
			clearInterval(again);
			if (this.#models === held) this.#models = undefined;
		});
	}

	/** The router's request code, as a model provider kind gives it. */
	provider(): Provider {
		const stream: ProviderStreams["streamSimple"] = (model, context, options) =>
			lazyStream(model, () => this.#route(model, context, options), undefined, options?.signal);
		return {
			id: ROUTER_TYPE,
			name: "auto",
			auth: { apiKey: { name: "auto", resolve: async () => ({ auth: {} }) } },
			getModels: () => [],
			stream: (model, context, options) => stream(model, context, options as SimpleStreamOptions | undefined),
			streamSimple: stream,
		};
	}

	/** The first account's answer to a request of route `route`, once its content starts. */
	async #route(
		route: Model<Api>,
		context: Parameters<ProviderStreams["streamSimple"]>[1],
		options: SimpleStreamOptions | undefined,
	): Promise<AssistantMessageEventStream> {
		const router = this.#router;
		const models = this.#models;
		if (!isRoute(route.id)) throw new Error(`auto: no route ${route.id}`);
		if (router === undefined || models === undefined) throw new Error("auto: the router is still loading");
		const wanted = ROUTES[route.id].model;
		const signal = options?.signal;
		const asked = askContext(signal);
		// The accounts that list the model now: one that doesn't is no candidate, and nothing is wrong with it.
		const rows = (await models.list?.({}, asked)) ?? [];
		const offering = new Map(rows.map((row) => [String(row.provider), row]));
		const accounts = this.#accounts.filter((each) =>
			offering.get(each.thing)?.models.some(({ model }) => model === wanted),
		);
		const setup = router.setup.value;
		const ids = accounts.map((each) => String(each.thing));
		const conversation = options?.sessionId ?? "";
		const tried = new Set<string>();
		const problems: string[] = [];
		for (;;) {
			signal?.throwIfAborted();
			// Asked again after each refusal: its hold, and other sessions', count at once.
			const next = candidates(ids, setup, router.holds.value, this.#lastOf(router, conversation), epochNow()).find(
				(each) => !tried.has(each),
			);
			const account = accounts.find((each) => each.thing === next);
			if (next === undefined || account === undefined) break;
			tried.add(next);
			const name = offering.get(next)?.name ?? next;
			const broke = (text: string) => void this.#hold(router, refusalOf(next, text, epochNow()), BACKGROUND_CONTEXT);
			const opened = await this.#ask(account, models, wanted, context, options, broke).catch((error: unknown) => {
				signal?.throwIfAborted();
				return { kind: "failed" as const, text: textOf(error) };
			});
			if (opened.kind === "answers") {
				this.#served(router, conversation, next, wanted);
				return opened.stream;
			}
			const refusal = refusalOf(next, opened.text, epochNow());
			// The request's own fault: every account would answer it alike, so its error stands.
			if (refusal === undefined && opened.kind === "refused") return opened.stream;
			problems.push(`${name}: ${opened.text.slice(0, 200)}`);
			await this.#hold(router, refusal, askContext(signal));
		}
		throw new Error(noneLeft(route.id, ordered(ids, setup), offering, router.holds.value, problems));
	}

	/** Asks `account` for `wanted`: its answer once content starts, or its refusal. */
	async #ask(
		account: Account,
		models: Reference<typeof SessionModels>,
		wanted: string,
		context: Parameters<ProviderStreams["streamSimple"]>[1],
		options: SimpleStreamOptions | undefined,
		broke: (text: string) => void,
	): Promise<Opened> {
		const authorize = account.ref.authorize;
		if (authorize === undefined) throw new PluginError("pratik.fogtown.no-use", "its agents may not use it");
		const asked = askContext(options?.signal);
		const [definition, auth] = await Promise.all([
			// pi-ai's model id, one the account's rows list.
			models.definition?.({ provider: account.thing, model: wanted as ModelId }, asked),
			authorize({}, asked),
		]);
		if (definition === undefined) throw new Error("its models are still loading");
		const model = definition as Model<Api>;
		const code = (await loadProvider(account.ref.info.value.providerType)) ?? APIS[model.api]?.();
		if (code === undefined) throw new Error(`no request code for ${model.api}`);
		const provider = "id" in code && typeof code.id === "string" ? code.id : model.provider;
		const key = auth.auth.apiKey;
		const stream = code.streamSimple({ ...model, provider, baseUrl: auth.auth.baseUrl ?? model.baseUrl }, context, {
			...options,
			// The next account is quicker than waiting out this one's limit.
			maxRetries: 1,
			maxRetryDelayMs: 5_000,
			...(key === undefined ? {} : { apiKey: key }),
			...(auth.env === undefined ? {} : { env: auth.env }),
			headers: mergeHeaders(options?.headers, auth.auth.headers) ?? {},
		});
		return opening(stream, key, broke);
	}

	/** Holds an account off for every session, where its refusal is the account's. */
	async #hold(router: RouterRef, refusal: ReturnType<typeof refusalOf>, context: Context): Promise<void> {
		if (refusal === undefined) return;
		await router
			.hold?.({ ...refusal, until: refusal.until as ReturnType<typeof epochNow> }, context)
			.catch((error: unknown) => reportError("fogtown: holding an account off", error, BACKGROUND_CONTEXT));
	}

	/** Who served a conversation last: as this worker knows, else as the router kept it over the worker's restart. */
	#lastOf(router: RouterRef, id: string): Last | undefined {
		const conversation = this.#conversations.get(id);
		return (
			this.#last.get(id) ??
			(conversation === undefined
				? undefined
				: router.serving.value.find((each) => each.session === this.#session && each.conversation === conversation))
		);
	}

	#served(router: RouterRef, conversation: string, provider: string, model: string): void {
		this.#last.delete(conversation);
		this.#last.set(conversation, { provider, at: epochNow() });
		const oldest = this.#last.size > REMEMBERED ? this.#last.keys().next().value : undefined;
		if (oldest !== undefined) this.#last.delete(oldest);
		const named = this.#conversations.get(conversation);
		void readUsage(router, this.#accounts);
		router
			.serve?.(
				{
					provider,
					model,
					...(this.#session === undefined || named === undefined
						? {}
						: { session: this.#session, conversation: named }),
				},
				BACKGROUND_CONTEXT,
			)
			.catch((error: unknown) => reportError("fogtown: saying who served", error, BACKGROUND_CONTEXT));
	}
}

type Opened =
	| { readonly kind: "answers"; readonly stream: AssistantMessageEventStream }
	| { readonly kind: "refused"; readonly stream: AssistantMessageEventStream; readonly text: string }
	| { readonly kind: "failed"; readonly text: string };

/**
 * Reads `source` up to its first content: an answer (its events so far first, the rest as they come), or a refusal
 * (an error before any content), its key taken out of its text. `broke` hears an error after content.
 */
export async function opening(
	source: AsyncIterable<AssistantMessageEvent>,
	key: string | undefined,
	broke: (text: string) => void = () => {},
): Promise<Opened> {
	const events = source[Symbol.asyncIterator]();
	const before: AssistantMessageEvent[] = [];
	for (;;) {
		const { value, done } = await events.next();
		if (done === true) return { kind: "failed", text: "it answered nothing" };
		const event = clean(value, key);
		if (event.type === "error" && event.reason === "error")
			return {
				kind: "refused",
				stream: replay([...before, event], undefined, key),
				text: event.error.errorMessage ?? "",
			};
		before.push(event);
		if (event.type !== "start") return { kind: "answers", stream: replay(before, events, key, broke) };
	}
}

/** A stream of `before` and then what `rest` still gives. */
function replay(
	before: readonly AssistantMessageEvent[],
	rest: AsyncIterator<AssistantMessageEvent> | undefined,
	key: string | undefined,
	broke: (text: string) => void = () => {},
): AssistantMessageEventStream {
	const stream = createAssistantMessageEventStream();
	let end: AssistantMessage | undefined;
	const push = (event: AssistantMessageEvent) => {
		if (event.type === "done") end = event.message;
		if (event.type === "error") end = event.error;
		stream.push(event);
	};
	void (async () => {
		for (const event of before) push(event);
		while (rest !== undefined && end === undefined) {
			const { value, done } = await rest.next();
			if (done === true) break;
			const event = clean(value, key);
			// Before the agent hears of it: its retry must find the hold.
			if (event.type === "error" && event.reason === "error") broke(event.error.errorMessage ?? "");
			push(event);
		}
		stream.end(end);
	})().catch((error: unknown) => {
		reportError("fogtown: an account's answer broke off", error, BACKGROUND_CONTEXT);
		stream.end(end);
	});
	return stream;
}

/** An error event without the key: a server may echo it. */
function clean(event: AssistantMessageEvent, key: string | undefined): AssistantMessageEvent {
	const text = event.type === "error" ? event.error.errorMessage : undefined;
	if (event.type !== "error" || text === undefined || key === undefined || key.length < 8 || !text.includes(key))
		return event;
	return { ...event, error: { ...event.error, errorMessage: text.replaceAll(key, "[key]") } };
}

/** Sova's words for a route nobody can serve, with why and when the first account is back. */
function noneLeft(
	route: string,
	ids: readonly string[],
	offering: ReadonlyMap<string, { readonly name: string }>,
	holds: Parameters<typeof heldAt>[0],
	problems: readonly string[],
): string {
	const now = epochNow();
	if (ids.length === 0)
		return `auto/${route}: no account that is on offers ${isRoute(route) ? ROUTES[route].model : route}`;
	const names = ids.map((each) => offering.get(each)?.name ?? each).join(", ");
	const back = ids.flatMap((each) => heldAt(holds, each, now)?.until ?? []);
	const minutes = back.length === 0 ? undefined : Math.max(1, Math.ceil((Math.min(...back) - now) / 60_000));
	return [
		`auto/${route}: none of ${names} is available`,
		...(minutes === undefined ? [] : [`the first is asked again in ${minutes} min`]),
		...problems,
	].join("; ");
}

const askContext = (signal: AbortSignal | undefined): Context =>
	withAbortSignal(
		AbortSignal.any([AbortSignal.timeout(ASK_MS), ...(signal === undefined ? [] : [signal])]),
		BACKGROUND_CONTEXT,
	);

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
