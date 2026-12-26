// What runs in a page for the agent, in a world of its own the page's scripts can't reach: a reading of its text and of
// the elements one can act on, numbered, and where a numbered one is. A password's value is never read.

export type PageElement = { ref: number; role: string; name: string; value?: string; state?: string };
export type PageReading = {
	url: string;
	title: string;
	text: string;
	cut: boolean;
	elements: PageElement[];
	more: number;
	scroll: { top: number; view: number; height: number };
};
export type Spot = { x: number; y: number; name: string; covered?: string } | { gone: true };

/* biome-ignore-start lint/suspicious/noExplicitAny: it runs in the page, whose types this project doesn't load. */
function read(limits: { text: number; elements: number }): PageReading {
	const world = globalThis as any;
	const { document, innerHeight, innerWidth } = world;
	const found: any[] = [];
	const ACT =
		"a[href],button,input:not([type=hidden]),textarea,select,summary,[contenteditable=''],[contenteditable=true],[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=switch],[role=combobox],[role=textbox],[onclick]";
	const walk = (root: any) => {
		for (const each of root.querySelectorAll("*")) {
			if (each.matches(ACT)) found.push(each);
			if (each.shadowRoot) walk(each.shadowRoot);
		}
	};
	walk(document);
	const seen = found.filter((each) => {
		const box = each.getBoundingClientRect();
		return (
			box.width > 1 && box.height > 1 && each.checkVisibility({ visibilityProperty: true, opacityProperty: true })
		);
	});
	// What is in view first: a long page's list is cut.
	const near = (each: any) => {
		const box = each.getBoundingClientRect();
		return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth ? 0 : 1;
	};
	const listed = seen
		.map((each) => [near(each), each])
		.sort((a, b) => a[0] - b[0])
		.map(([, each]) => each)
		.slice(0, limits.elements);
	world.townElements = listed;
	const line = (text: unknown, max: number) =>
		String(text ?? "")
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, max);
	const nameOf = (each: any) =>
		line(
			each.getAttribute("aria-label") ||
				each.labels?.[0]?.innerText ||
				each.innerText ||
				each.getAttribute("placeholder") ||
				each.getAttribute("title") ||
				each.querySelector?.("img[alt]")?.alt ||
				each.getAttribute("name") ||
				(each.type === "submit" ? each.value : ""),
			120,
		);
	const all = String(document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n");
	return {
		url: String(world.location.href),
		title: String(document.title),
		text: all.slice(0, limits.text),
		cut: all.length > limits.text,
		elements: listed.map((each, ref) => {
			const tag = each.tagName.toLowerCase();
			const role =
				each.getAttribute("role") || (tag === "a" ? "link" : tag === "input" ? `input ${each.type}` : tag);
			const states = [
				each.disabled && "disabled",
				(each.checked || each.getAttribute("aria-checked") === "true") && "checked",
				each.getAttribute("aria-expanded") === "true" && "expanded",
				(each.selected || each.getAttribute("aria-selected") === "true") && "selected",
			].filter(Boolean);
			const secret = each.type === "password";
			const typed = secret
				? each.value
					? "(hidden)"
					: ""
				: ["input", "textarea", "select"].includes(tag)
					? each.value
					: "";
			return {
				ref,
				role,
				name: nameOf(each),
				...(typed ? { value: line(typed, 120) } : {}),
				...(states.length > 0 ? { state: states.join(", ") } : {}),
			};
		}),
		more: seen.length - listed.length,
		scroll: {
			top: Math.round(world.scrollY),
			view: innerHeight,
			height: document.documentElement?.scrollHeight ?? 0,
		},
	};
}

function spot(ref: number): Spot {
	const each = (globalThis as any).townElements?.[ref];
	if (!each?.isConnected) return { gone: true };
	const { innerHeight, innerWidth } = globalThis as any;
	let box = each.getBoundingClientRect();
	// In view already: the page stays where the person looks at it.
	if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) {
		each.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
		box = each.getBoundingClientRect();
	}
	const x = box.left + box.width / 2;
	const y = box.top + box.height / 2;
	const top = each.getRootNode().elementFromPoint(x, y);
	const free =
		!top ||
		each.contains(top) ||
		top.contains(each) ||
		[...(each.labels ?? [])].some((label: any) => label.contains(top));
	const name = String(
		each.getAttribute("aria-label") ||
			each.labels?.[0]?.innerText ||
			each.innerText ||
			each.getAttribute("placeholder") ||
			"the page",
	)
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 60);
	return { x, y, name, ...(free ? {} : { covered: String(top.innerText || top.tagName).slice(0, 80) }) };
}

/** Puts the caret in a numbered field, its text selected so typing replaces it. */
function focus(ref: number): string | null {
	const each = (globalThis as any).townElements?.[ref];
	if (!each?.isConnected) return "gone";
	each.focus();
	if (typeof each.select === "function") each.select();
	else if (each.isContentEditable) (globalThis as any).getSelection().selectAllChildren(each);
	else return "not a field";
	return null;
}

/** Chooses a list's option by its text or its value. */
function choose(ref: number, option: string): string | null {
	const each = (globalThis as any).townElements?.[ref];
	if (!each?.isConnected) return "gone";
	if (each.tagName !== "SELECT") return "not a list";
	const found = [...each.options].find((one: any) => one.text.trim() === option || one.value === option);
	if (!found)
		return `no such option; it has: ${[...each.options]
			.map((one: any) => one.text.trim())
			.join(" | ")
			.slice(0, 400)}`;
	each.value = found.value;
	for (const kind of ["input", "change"]) each.dispatchEvent(new (globalThis as any).Event(kind, { bubbles: true }));
	return null;
}
/* biome-ignore-end lint/suspicious/noExplicitAny: see above. */

/** A call of `script` as text. A bundler that keeps names wraps functions in `__name`, which the page lacks. */
const call = (script: (...args: never[]) => unknown, ...args: readonly unknown[]): string =>
	`((__name) => (${script.toString()})(${args.map((each) => JSON.stringify(each)).join(",")}))((each) => each)`;
export const readScript = (limits: { text: number; elements: number }) => call(read, limits);
export const spotScript = (ref: number) => call(spot, ref);
export const focusScript = (ref: number) => call(focus, ref);
export const chooseScript = (ref: number, option: string) => call(choose, ref, option);
export const SELECTION_SCRIPT = "String(getSelection())";
