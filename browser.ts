// The browser (`pratik.fogtown.browser`): a Chromium on the server's machine that people and agents share, one per
// thing. People see its page live and use it; the agents read and act on it with tools (browser-tools.ts).
import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { sovaPlugin } from "./plugin.ts";

const Text = str({ max: 4_000 });
export const PageState = obj({
	/** Whether Chromium runs: it starts at the first use and stops a while after the last. */
	status: oneOf("off", "starting", "on", "failed"),
	problem: union([Text, nul()]),
	url: Text,
	title: Text,
	loading: bool(),
	tabs: arr(obj({ id: Text, title: Text, active: bool() })),
	/** A person drives: the agents' tools are refused meanwhile. */
	person: bool(),
});
export type PageState = Static<typeof PageState>;

/** A picture of the page, a JPEG in base64, and the page's size in CSS pixels. */
export const Frame = obj({ data: str(), width: int(), height: int() });
export type Frame = Static<typeof Frame>;
/** Where the agent acted, for people to see. */
export const Act = obj({ x: num(), y: num(), text: str({ max: 200 }) });

const Modifiers = int({ min: 0, max: 15 });
export const Input = union([
	obj({
		kind: oneOf("move", "down", "up"),
		x: num(),
		y: num(),
		button: oneOf("none", "left", "middle", "right"),
		clicks: int({ min: 0, max: 3 }),
		modifiers: Modifiers,
	}),
	obj({ kind: oneOf("wheel"), x: num(), y: num(), dx: num(), dy: num(), modifiers: Modifiers }),
	obj({
		kind: oneOf("keydown", "keyup"),
		key: str({ max: 40 }),
		code: str({ max: 40 }),
		keyCode: int({ min: 0, max: 65_535 }),
		modifiers: Modifiers,
	}),
	obj({ kind: oneOf("text"), text: str({ max: 100_000 }) }),
]);
export type Input = Static<typeof Input>;

export const Reading = obj({
	url: str(),
	title: str(),
	text: str(),
	cut: bool(),
	elements: arr(obj({ ref: int(), role: str(), name: str(), value: opt(str()), state: opt(str()) })),
	more: int(),
	scroll: obj({ top: int(), view: int(), height: int() }),
	/** What happened that the page doesn't show: a dialog answered, a download refused. */
	notes: arr(str()),
});
export type Reading = Static<typeof Reading>;

/** One step of the agent's. */
export const Step = union([
	obj({ kind: oneOf("go"), to: Text }),
	obj({ kind: oneOf("back", "forward", "reload") }),
	obj({ kind: oneOf("click"), ref: int({ min: 0 }) }),
	obj({ kind: oneOf("type"), ref: int({ min: 0 }), text: str({ max: 100_000 }), enter: opt(bool()) }),
	obj({ kind: oneOf("choose"), ref: int({ min: 0 }), option: Text }),
	obj({ kind: oneOf("press"), key: str({ max: 40 }) }),
	obj({ kind: oneOf("scroll"), screens: num({ min: -50, max: 50 }) }),
	obj({ kind: oneOf("tab"), id: Text, close: opt(bool()) }),
]);
export type Step = Static<typeof Step>;

export const Size = obj({ width: int({ min: 200, max: 2_560 }), height: int({ min: 150, max: 1_600 }) });

export const BrowserView = sovaPlugin.view("browser");
export const Browser = sovaPlugin.thing("browser", {
	version: 1,
	make: { atLeast: editor },
	state: { page: PageState },
	events: { frame: Frame, act: Act },
	methods: {
		/** Someone looks: pictures come while looks do. `first` asks for one now. */
		look: method(obj({ first: bool() })),
		resize: method(Size),
		input: method(Input),
		/** A person's step from the bar: an address, back, a tab. */
		navigate: method(Step),
		copy: method(undefined, str()),
		drive: method(obj({ person: bool() })),
		read: method(undefined, Reading),
		picture: method(undefined, Frame),
		step: method(Step, Reading),
	},
	ticks: {
		watch: {
			label: messages.message("tickWatch"),
			for: "people",
			gives: ["page", "frame", "act", "look"],
			atLeast: viewer,
		},
		use: {
			label: messages.message("tickBrowse"),
			for: "people",
			gives: ["watch", "resize", "input", "navigate", "copy", "drive"],
			atLeast: editor,
		},
		work: {
			label: messages.message("tickWork"),
			for: "agents",
			gives: ["page", "read", "picture", "step"],
			atLeast: editor,
		},
	},
	input: obj({}),
});
export type BrowserId = IdOf<typeof Browser>;
export const BrowserId = str<BrowserId>();
