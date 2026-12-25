// The browser on the server: one Chromium per thing, shared by everyone who holds it, kept a while after the last.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import {
	bool,
	event,
	type FacetHost,
	method,
	obj,
	type PiRoamPrincipal,
	PluginError,
	str,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Act, Browser, BrowserId, Frame, Input, PageState, Reading, Size, Step } from "./browser.ts";
import { Browsing, OFF, Refusal } from "./browsing.ts";
import { sovaPlugin } from "./plugin.ts";

/** Kept this long after its last use, so an agent's next turn finds its page as it left it. */
const KEPT_MS = 20 * 60_000;

const LastPage = sovaPlugin.thingValue(Browser, "last-page", { version: 1, schema: str({ max: 4_000 }), empty: "" });

const Live = sovaPlugin.local("browsing", {
	version: 1,
	params: { browser: BrowserId },
	members: {
		page: PageState,
		frame: event(Frame),
		act: event(Act),
		look: method(obj({ first: bool() })),
		resize: method(Size),
		input: method(Input),
		navigate: method(Step),
		copy: method(undefined, str()),
		drive: method(obj({ person: bool() })),
		read: method(undefined, Reading),
		picture: method(undefined, Frame),
		step: method(Step, Reading),
		/** The thing is deleted: Chromium ends, and its sign-ins and history go. */
		erase: method(obj({})),
	},
});

/** A refusal in its own words for whoever called; anything else is a fault, reported as one. */
async function said<T>(work: Promise<T>): Promise<T> {
	try {
		return await work;
	} catch (error) {
		if (error instanceof Refusal) throw new PluginError(sovaPlugin.id("browser-refused"), error.message);
		throw error;
	}
}

export function serveBrowser(host: FacetHost<PiRoamPrincipal>): void {
	const folderOf = (dataDir: string, browser: BrowserId) => join(dataDir, "fogtown-browsers", String(browser));
	host.serve(
		Live,
		({ browser }, self) => {
			const runtime = self.registry(ServerRuntime);
			const last = LastPage.at(self, browser);
			const page = self.writable<PageState>(OFF);
			const frame = self.events<Frame>();
			const act = self.events<{ x: number; y: number; text: string }>();
			let kept: string | undefined;
			const browsing = self.open(
				async () =>
					new Browsing(folderOf(runtime.value.dataDir, browser), () => kept ?? last.value.value, {
						state: (now) => page.set(now),
						frame: (now) => frame.emit(now),
						act: (now) => act.emit(now),
						at: (url) => {
							kept = url.slice(0, 4_000);
						},
					}),
				(opened) => opened.close(),
			);
			const keep = async (ctx: Parameters<typeof last.update>[1]) => {
				const url = kept;
				if (url !== undefined && url !== last.value.value) await last.update(() => url, ctx);
			};
			return {
				page: self.derive([page], ([now]) => now),
				frame,
				act,
				look: async ({ first }, ctx) => {
					await said(browsing.value.look(first));
					await keep(ctx);
					return null;
				},
				resize: (size) => said(browsing.value.resize(size)).then(() => null),
				input: (input) => said(browsing.value.input(input)).then(() => null),
				navigate: (step) => said(browsing.value.navigate(step)).then(() => null),
				copy: () => said(browsing.value.copy()),
				drive: async ({ person }) => {
					browsing.value.drive(person);
					return null;
				},
				read: () => said(browsing.value.read()),
				picture: () => said(browsing.value.picture()),
				step: async (step, ctx) => {
					const reading = await said(browsing.value.step(step));
					await keep(ctx);
					return reading;
				},
				erase: async () => {
					await browsing.value.close();
					const folder = folderOf(runtime.value.dataDir, browser);
					await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
					return null;
				},
			};
		},
		{ linger: KEPT_MS },
	);
	thingServer(host, Browser, {
		values: [LastPage],
		implement: ({ thing, self }) => {
			const live = self.get(Live, { browser: thing });
			return {
				page: () => live.page,
				frame: () => live.frame,
				act: () => live.act,
				look: (args, ctx) => live.look(args, ctx),
				resize: (args, ctx) => live.resize(args, ctx),
				input: (args, ctx) => live.input(args, ctx),
				navigate: (args, ctx) => live.navigate(args, ctx),
				copy: (ctx) => live.copy(ctx),
				drive: (args, ctx) => live.drive(args, ctx),
				read: (ctx) => live.read(ctx),
				picture: (ctx) => live.picture(ctx),
				step: (args, ctx) => live.step(args, ctx),
			};
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Live, { browser: thing })).erase({}, ctx);
		},
	});
}
