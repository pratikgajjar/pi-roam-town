// One browser's life: Chromium started at its first use, its tabs, the pictures while someone looks, and the steps of
// people and agents. A page is untrusted: only web addresses open, downloads are refused, dialogs never block.

import { addressOf } from "./address.ts";
import type { Frame, Input, PageState, Reading, Step } from "./browser.ts";
import { type CdpEvent, Chromium } from "./chromium.ts";
import { downOf, KEY_NAMES, pressOf, upOf } from "./keys.ts";
import {
	chooseScript,
	focusScript,
	type PageReading,
	readScript,
	SELECTION_SCRIPT,
	type Spot,
	spotScript,
} from "./page-script.ts";

/** A step that can't be done, in words for who asked. */
export class Refusal extends Error {}

export type Heard = {
	readonly state: (state: PageState) => void;
	readonly frame: (frame: Frame) => void;
	readonly act: (act: { x: number; y: number; text: string }) => void;
	/** The address to come back to at the next start. */
	readonly at: (url: string) => void;
};
type Tab = {
	readonly id: string;
	readonly session: string;
	/** The page's own frame: another frame's loading is no loading of the page. */
	frame: string;
	title: string;
	url: string;
	loading: boolean;
	world?: number | undefined;
};

const LOOK_MS = 12_000;
const FRAME_MS = 70;
const SHARP_AFTER_MS = 250;
const LIMITS = { text: 12_000, elements: 150 };
export const OFF: PageState = {
	status: "off",
	problem: null,
	url: "",
	title: "",
	loading: false,
	tabs: [],
	person: false,
};
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Browsing {
	readonly #folder: string;
	readonly #heard: Heard;
	readonly #start: () => string;
	#chromium: Promise<Chromium> | undefined;
	#tabs: Tab[] = [];
	#active: string | undefined;
	#status: PageState["status"] = "off";
	#problem: string | null = null;
	#person = false;
	#size = { width: 1_100, height: 750 };
	#looked = 0;
	#casting: string | undefined;
	#last: Frame | undefined;
	#raw = "";
	#sharp: NodeJS.Timeout | undefined;
	#idle: NodeJS.Timeout | undefined;
	#notes: string[] = [];
	#steps: Promise<unknown> = Promise.resolve();
	/** Chromium drops a click that comes while it takes a picture: input waits for one, and none starts during input. */
	#shooting: Promise<unknown> = Promise.resolve();
	#hands = 0;
	#closed = false;

	constructor(folder: string, start: () => string, heard: Heard) {
		this.#folder = folder;
		this.#start = start;
		this.#heard = heard;
	}

	// ── Its life ──

	#running(): Promise<Chromium> {
		if (this.#closed) return Promise.reject(new Refusal("the browser closed"));
		this.#chromium ??= this.#launch().catch((error: unknown) => {
			this.#chromium = undefined;
			this.#status = "failed";
			this.#problem = error instanceof Error ? error.message : String(error);
			this.#tell();
			throw new Refusal(this.#problem);
		});
		return this.#chromium;
	}

	async #launch(): Promise<Chromium> {
		this.#status = "starting";
		this.#problem = null;
		this.#tell();
		const waiting: CdpEvent[] = [];
		let hear = (event: CdpEvent): void => {
			waiting.push(event);
		};
		const chromium = await Chromium.start(
			this.#folder,
			(event) => hear(event),
			() => this.#ended(),
		);
		hear = (event) => this.#event(chromium, event);
		for (const event of waiting.splice(0)) hear(event);
		await chromium.send("Browser.setDownloadBehavior", { behavior: "deny", eventsEnabled: true });
		await chromium.send("Target.setDiscoverTargets", { discover: true });
		for (let waited = 0; this.#tab === undefined && waited < 5_000; waited += 25) await pause(25);
		const tab = this.#tab;
		if (tab === undefined) throw new Error("the browser opened no page");
		this.#status = "on";
		this.#tell();
		const url = addressOf(this.#start());
		if (url !== undefined && url !== "about:blank")
			await chromium.send("Page.navigate", { url }, tab.session).catch(() => {});
		return chromium;
	}

	#ended(): void {
		this.#chromium = undefined;
		this.#tabs = [];
		this.#active = undefined;
		this.#casting = undefined;
		this.#last = undefined;
		this.#raw = "";
		clearTimeout(this.#sharp);
		if (this.#status === "on") this.#status = "off";
		this.#tell();
	}

	/** Ends it for good, with its folder free to delete. */
	async close(): Promise<void> {
		this.#closed = true;
		clearTimeout(this.#idle);
		clearTimeout(this.#sharp);
		await (await this.#chromium?.catch(() => undefined))?.close();
	}

	get #tab(): Tab | undefined {
		return this.#tabs.find(({ id }) => id === this.#active);
	}

	async #on(): Promise<{ chromium: Chromium; tab: Tab }> {
		const chromium = await this.#running();
		const tab = this.#tab;
		if (tab === undefined) throw new Refusal("the browser has no page open");
		return { chromium, tab };
	}

	#tell(): void {
		if (this.#closed) return;
		const tab = this.#tab;
		if (tab !== undefined && /^https?:/.test(tab.url)) this.#heard.at(tab.url);
		this.#heard.state({
			status: this.#status,
			problem: this.#problem,
			url: (tab?.url ?? "").slice(0, 4_000),
			title: (tab?.title ?? "").slice(0, 4_000),
			loading: tab?.loading ?? false,
			tabs: this.#tabs.map(({ id, title, url }) => ({
				id,
				title: (title || url).slice(0, 200),
				active: id === this.#active,
			})),
			person: this.#person,
		});
	}

	// ── What Chromium says ──

	#event(chromium: Chromium, { method, params, sessionId }: CdpEvent): void {
		const p = params as Record<string, never>;
		const tab = this.#tabs.find(({ session }) => session === sessionId);
		switch (method) {
			case "Target.targetCreated": {
				const { targetId, type } = p.targetInfo as { targetId: string; type: string };
				if (type === "page") void this.#attach(chromium, targetId).catch(() => {});
				return;
			}
			case "Target.targetInfoChanged": {
				const info = p.targetInfo as { targetId: string; title: string; url: string };
				const changed = this.#tabs.find(({ id }) => id === info.targetId);
				if (changed === undefined) return;
				changed.title = info.title;
				changed.url = info.url;
				this.#tell();
				return;
			}
			case "Target.targetDestroyed":
				this.#gone(chromium, p.targetId);
				return;
			case "Page.frameStartedLoading":
			case "Page.frameStoppedLoading":
				if (tab === undefined || p.frameId !== tab.frame) return;
				tab.loading = method === "Page.frameStartedLoading";
				this.#tell();
				if (!tab.loading) void this.#name(chromium, tab).catch(() => {});
				return;
			case "Page.frameNavigated": {
				const frame = p.frame as { id: string; parentId?: string };
				if (tab === undefined || frame.parentId !== undefined) return;
				tab.frame = frame.id;
				tab.world = undefined;
				return;
			}
			case "Page.javascriptDialogOpening": {
				const { type, message } = p as unknown as { type: string; message: string };
				// An alert or a leave is let through; a question is answered no: nobody was asked.
				const accept = type === "alert" || type === "beforeunload";
				this.#note(`the page's ${type} "${message.slice(0, 200)}" was ${accept ? "accepted" : "answered no"}`);
				void chromium.send("Page.handleJavaScriptDialog", { accept }, sessionId).catch(() => {});
				return;
			}
			case "Browser.downloadWillBegin":
				this.#note(`a download was refused: ${String(p.suggestedFilename).slice(0, 200)}`);
				return;
			case "Page.screencastFrame":
				this.#frame(chromium, p.data, p.sessionId, sessionId);
				return;
		}
	}

	/** A loaded page's title: Chromium's own word of it may come late, or not. */
	async #name(chromium: Chromium, tab: Tab): Promise<void> {
		const { result } = await chromium.send<{ result: { value?: unknown } }>(
			"Runtime.evaluate",
			{ expression: "document.title", returnByValue: true },
			tab.session,
		);
		if (typeof result.value !== "string" || result.value === "" || result.value === tab.title) return;
		tab.title = result.value;
		this.#tell();
	}

	#note(text: string): void {
		this.#notes = [...this.#notes, text].slice(-10);
	}

	async #attach(chromium: Chromium, id: string): Promise<void> {
		if (this.#tabs.some((tab) => tab.id === id)) return;
		const { sessionId: session } = await chromium.send<{ sessionId: string }>("Target.attachToTarget", {
			targetId: id,
			flatten: true,
		});
		await chromium.send("Page.enable", {}, session);
		const { frameTree } = await chromium.send<{ frameTree: { frame: { id: string; url: string } } }>(
			"Page.getFrameTree",
			{},
			session,
		);
		this.#tabs.push({ id, session, frame: frameTree.frame.id, url: frameTree.frame.url, title: "", loading: false });
		// A page that opened another shows it, as a browser does.
		await this.#show(chromium, id);
	}

	#gone(chromium: Chromium, id: string): void {
		const at = this.#tabs.findIndex((tab) => tab.id === id);
		if (at < 0) return;
		this.#tabs.splice(at, 1);
		if (this.#active !== id) {
			this.#tell();
			return;
		}
		this.#active = undefined;
		const next = this.#tabs[Math.max(0, at - 1)];
		if (next === undefined) void chromium.send("Target.createTarget", { url: "about:blank" }).catch(() => {});
		else void this.#show(chromium, next.id).catch(() => {});
		this.#tell();
	}

	async #show(chromium: Chromium, id: string): Promise<void> {
		await this.#uncast(chromium);
		this.#active = id;
		this.#tell();
		await this.#fit(chromium);
		await this.#cast(chromium);
	}

	// ── Pictures ──

	async #fit(chromium: Chromium): Promise<void> {
		const tab = this.#tab;
		if (tab === undefined) return;
		await chromium.send(
			"Emulation.setDeviceMetricsOverride",
			{ ...this.#size, deviceScaleFactor: 2, mobile: false },
			tab.session,
		);
	}

	async #cast(chromium: Chromium): Promise<void> {
		const tab = this.#tab;
		if (tab === undefined || this.#casting === tab.session || Date.now() - this.#looked > LOOK_MS) return;
		this.#casting = tab.session;
		const { width, height } = this.#size;
		await chromium.send(
			"Page.startScreencast",
			{ format: "jpeg", quality: 70, maxWidth: width, maxHeight: height },
			tab.session,
		);
	}

	async #uncast(chromium: Chromium): Promise<void> {
		const session = this.#casting;
		this.#casting = undefined;
		clearTimeout(this.#sharp);
		if (session !== undefined) await chromium.send("Page.stopScreencast", {}, session).catch(() => {});
	}

	#frame(chromium: Chromium, data: string, number: number, session: string | undefined): void {
		// Answered a little later, so a busy page sends no more pictures than are worth seeing.
		setTimeout(
			() => void chromium.send("Page.screencastFrameAck", { sessionId: number }, session).catch(() => {}),
			FRAME_MS,
		);
		if (session !== this.#casting || data === this.#raw) return;
		this.#raw = data;
		this.#last = { data, ...this.#size };
		this.#heard.frame(this.#last);
		// The stream is soft on a sharp screen: once the page rests, one picture at twice the size.
		clearTimeout(this.#sharp);
		this.#sharp = setTimeout(() => void this.#sharpen(chromium).catch(() => {}), SHARP_AFTER_MS);
	}

	async #sharpen(chromium: Chromium): Promise<void> {
		if (this.#hands > 0) {
			this.#sharp = setTimeout(() => void this.#sharpen(chromium).catch(() => {}), SHARP_AFTER_MS);
			return;
		}
		const raw = this.#raw;
		const frame = await this.#shoot(chromium);
		if (raw !== this.#raw || frame === undefined || this.#casting === undefined) return;
		this.#last = frame;
		this.#heard.frame(frame);
	}

	async #shoot(chromium: Chromium): Promise<Frame | undefined> {
		const tab = this.#tab;
		if (tab === undefined) return undefined;
		const size = this.#size;
		const shot = chromium.send<{ data: string }>(
			"Page.captureScreenshot",
			{ format: "jpeg", quality: 80 },
			tab.session,
		);
		this.#shooting = shot.catch(() => {});
		const { data } = await shot;
		return { data, ...size };
	}

	async look(first: boolean): Promise<void> {
		this.#looked = Date.now();
		clearTimeout(this.#idle);
		this.#idle = setTimeout(() => {
			void this.#chromium?.then((chromium) => this.#uncast(chromium)).catch(() => {});
		}, LOOK_MS);
		const chromium = await this.#running();
		await this.#cast(chromium);
		if (first && this.#last !== undefined) this.#heard.frame(this.#last);
	}

	async resize(size: { width: number; height: number }): Promise<void> {
		if (size.width === this.#size.width && size.height === this.#size.height) return;
		this.#size = size;
		const chromium = await this.#running();
		await this.#uncast(chromium);
		await this.#fit(chromium);
		await this.#cast(chromium);
	}

	async #handling<T>(work: () => Promise<T>): Promise<T> {
		this.#hands++;
		try {
			await this.#shooting;
			return await work();
		} finally {
			this.#hands--;
		}
	}

	picture(): Promise<Frame> {
		return this.#inTurn(async () => {
			this.#mayWork();
			const frame = await this.#shoot((await this.#on()).chromium);
			if (frame === undefined) throw new Refusal("the browser has no page open");
			return frame;
		});
	}

	// ── A person's hands ──

	drive(person: boolean): void {
		this.#person = person;
		this.#tell();
	}

	input = (input: Input): Promise<void> => this.#handling(() => this.#input(input));

	async #input(input: Input): Promise<void> {
		const { chromium, tab } = await this.#on();
		const mouse = (type: string, more: Record<string, unknown>) =>
			chromium.send("Input.dispatchMouseEvent", { type, ...more }, tab.session);
		switch (input.kind) {
			case "move":
			case "down":
			case "up": {
				const { x, y, button, clicks, modifiers } = input;
				const type =
					input.kind === "move" ? "mouseMoved" : input.kind === "down" ? "mousePressed" : "mouseReleased";
				await mouse(type, { x, y, button, clickCount: clicks, modifiers });
				return;
			}
			case "wheel":
				await mouse("mouseWheel", {
					x: input.x,
					y: input.y,
					deltaX: input.dx,
					deltaY: input.dy,
					modifiers: input.modifiers,
				});
				return;
			case "keydown":
			case "keyup":
				await chromium.send(
					"Input.dispatchKeyEvent",
					input.kind === "keydown" ? downOf(input) : upOf(input),
					tab.session,
				);
				return;
			case "text":
				await chromium.send("Input.insertText", { text: input.text }, tab.session);
		}
	}

	copy = (): Promise<string> => this.#evaluate<string>(SELECTION_SCRIPT);

	navigate = (step: Step): Promise<void> => this.#handling(() => this.#do(step));

	// ── The agent's steps ──

	#mayWork(): void {
		if (this.#person)
			throw new Refusal("a person is using this browser now: wait for them to hand it back, or ask them to");
	}

	/** One after another: two calls at once would act on each other's page. */
	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		const done = this.#steps.then(work);
		this.#steps = done.catch(() => {});
		return done;
	}

	step(step: Step): Promise<Reading> {
		return this.#inTurn(async () => {
			this.#mayWork();
			await this.#handling(() => this.#do(step));
			await this.#settled();
			return this.read();
		});
	}

	async read(): Promise<Reading> {
		this.#mayWork();
		await this.#on();
		const reading = await this.#evaluate<PageReading>(readScript(LIMITS));
		this.#mayWork();
		return { ...reading, notes: this.#notes.splice(0) };
	}

	async #settled(): Promise<void> {
		await pause(250);
		for (let calm = 0, waited = 0; calm < 300 && waited < 10_000; waited += 50) {
			calm = this.#tab?.loading === false ? calm + 50 : 0;
			await pause(50);
		}
	}

	async #evaluate<T>(expression: string): Promise<T> {
		const { chromium, tab } = await this.#on();
		for (let again = false; ; again = true) {
			tab.world ??= (
				await chromium.send<{ executionContextId: number }>(
					"Page.createIsolatedWorld",
					{ frameId: tab.frame, worldName: "fogtown" },
					tab.session,
				)
			).executionContextId;
			try {
				const { result, exceptionDetails } = await chromium.send<{
					result: { value: T };
					exceptionDetails?: { text: string };
				}>("Runtime.evaluate", { expression, contextId: tab.world, returnByValue: true }, tab.session);
				if (exceptionDetails !== undefined)
					throw new Refusal(`the page could not be read: ${exceptionDetails.text}`);
				return result.value;
			} catch (error) {
				// The page moved on meanwhile: once more, in the new one.
				if (again || error instanceof Refusal) throw error;
				tab.world = undefined;
			}
		}
	}

	async #spot(ref: number, text: (name: string) => string): Promise<{ x: number; y: number }> {
		const spot = await this.#evaluate<Spot>(spotScript(ref));
		if ("gone" in spot) throw new Refusal(`element ${ref} is gone: read the page again`);
		if (spot.covered !== undefined)
			throw new Refusal(`element ${ref} is covered by "${spot.covered}": close or scroll that away first`);
		this.#heard.act({ x: spot.x, y: spot.y, text: text(spot.name).slice(0, 200) });
		return spot;
	}

	async #press(name: string): Promise<void> {
		const press = pressOf(name);
		if (press === undefined) throw new Refusal(`no key ${name}: one character, or ${KEY_NAMES.join(", ")}`);
		const { chromium, tab } = await this.#on();
		await chromium.send("Input.dispatchKeyEvent", downOf(press), tab.session);
		await chromium.send("Input.dispatchKeyEvent", upOf(press), tab.session);
	}

	async #do(step: Step): Promise<void> {
		const { chromium, tab } = await this.#on();
		switch (step.kind) {
			case "go": {
				const url = addressOf(step.to);
				if (url === undefined) throw new Refusal("only http and https addresses open here");
				const { errorText } = await chromium.send<{ errorText?: string }>("Page.navigate", { url }, tab.session);
				if (errorText !== undefined && errorText !== "net::ERR_ABORTED")
					throw new Refusal(`${url} did not open: ${errorText}`);
				return;
			}
			case "reload":
				await chromium.send("Page.reload", {}, tab.session);
				return;
			case "back":
			case "forward": {
				const { currentIndex, entries } = await chromium.send<{
					currentIndex: number;
					entries: readonly { id: number }[];
				}>("Page.getNavigationHistory", {}, tab.session);
				const entry = entries[currentIndex + (step.kind === "back" ? -1 : 1)];
				if (entry === undefined) throw new Refusal(`there is nothing to go ${step.kind} to`);
				await chromium.send("Page.navigateToHistoryEntry", { entryId: entry.id }, tab.session);
				return;
			}
			case "click": {
				const { x, y } = await this.#spot(step.ref, (name) => `click ${name}`);
				const at = { x, y, button: "left", clickCount: 1 };
				await chromium.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, tab.session);
				await chromium.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at }, tab.session);
				await chromium.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at }, tab.session);
				return;
			}
			case "type": {
				await this.#spot(step.ref, (name) => `type in ${name}`);
				const problem = await this.#evaluate<string | null>(focusScript(step.ref));
				if (problem !== null) throw new Refusal(`element ${step.ref}: ${problem}`);
				if (step.text === "") await this.#press("Delete");
				else await chromium.send("Input.insertText", { text: step.text }, tab.session);
				if (step.enter === true) await this.#press("Enter");
				return;
			}
			case "choose": {
				await this.#spot(step.ref, () => `choose ${step.option}`);
				const problem = await this.#evaluate<string | null>(chooseScript(step.ref, step.option));
				if (problem !== null) throw new Refusal(`element ${step.ref}: ${problem}`);
				return;
			}
			case "press":
				return this.#press(step.key);
			case "scroll": {
				const { width, height } = this.#size;
				await chromium.send(
					"Input.dispatchMouseEvent",
					{
						type: "mouseWheel",
						x: width / 2,
						y: height / 2,
						deltaX: 0,
						deltaY: Math.round(step.screens * height * 0.9),
					},
					tab.session,
				);
				return;
			}
			case "tab":
				if (!this.#tabs.some(({ id }) => id === step.id)) throw new Refusal("no such tab");
				if (step.close === true) await chromium.send("Target.closeTarget", { targetId: step.id });
				else await this.#show(chromium, step.id);
		}
	}
}
