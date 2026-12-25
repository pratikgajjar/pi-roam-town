// A browser, live: its tabs and address over the page's picture, which takes the person's mouse, wheel and keys. Where
// the agent acts, a block piece shows it.
import { ErrorLine, type ThingViewProps, useAction, useEvents, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type ClipboardEvent,
	type KeyboardEvent,
	type PointerEvent,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import type { Browser, Input, Step } from "./browser.ts";
import styles from "./browser-view.module.css";
import { messages } from "./messages.ts";

export const BROWSER_READ = ["page"] as const;

const LOOK_EVERY_MS = 5_000;
const RESIZE_AFTER_MS = 200;
const MOVE_EVERY_MS = 40;
const ACT_MS = 1_600;
const BUTTONS = ["left", "middle", "right"] as const;

type Modified = {
	readonly altKey: boolean;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
};
const modifiersOf = ({ altKey, ctrlKey, metaKey, shiftKey }: Modified) =>
	(altKey ? 1 : 0) + (ctrlKey ? 2 : 0) + (metaKey ? 4 : 0) + (shiftKey ? 8 : 0);

export function BrowserScreen({ held }: ThingViewProps<typeof Browser, typeof BROWSER_READ>) {
	const { t } = useMessages(messages);
	const { page } = held.data;
	const watch = held.can.watch;
	const use = held.can.use;
	const action = useAction(held);
	// Looks, sizes, the pointer and keys: each goes at once, in order, where `action` takes one press at a time.
	const stream = useAction(held);
	const screen = useRef<HTMLDivElement>(null);
	const image = useRef<HTMLImageElement>(null);
	const size = useRef({ width: 0, height: 0 });
	const moved = useRef(0);
	const [seen, setSeen] = useState(false);
	const [typed, setTyped] = useState<string>();
	const [act, setAct] = useState<{ x: number; y: number; text: string; at: number }>();

	useEvents(watch?.frame, ({ value }) => {
		size.current = value;
		if (image.current !== null) image.current.src = `data:image/jpeg;base64,${value.data}`;
		setSeen(true);
	});
	useEvents(watch?.act, ({ value }) => setAct({ ...value, at: Date.now() }));
	useEffect(() => {
		if (act === undefined) return;
		const gone = setTimeout(() => setAct(undefined), ACT_MS);
		return () => clearTimeout(gone);
	}, [act]);

	// Pictures come while someone looks.
	const look = useEffectEvent((first: boolean) => {
		if (document.visibilityState === "visible" && page.status !== "failed")
			void stream.overlap(async (ctx) => watch?.look({ first }, ctx));
	});
	useEffect(() => {
		look(true);
		const again = setInterval(() => look(false), LOOK_EVERY_MS);
		const back = () => look(true);
		document.addEventListener("visibilitychange", back);
		return () => {
			clearInterval(again);
			document.removeEventListener("visibilitychange", back);
		};
	}, []);

	const resize = useEffectEvent((width: number, height: number) => {
		if (width < 200 || height < 150) return;
		void stream.overlap(async (ctx) =>
			use?.resize({ width: Math.min(2_560, Math.round(width)), height: Math.min(1_600, Math.round(height)) }, ctx),
		);
	});
	useEffect(() => {
		const box = screen.current;
		if (box === null) return;
		let soon: ReturnType<typeof setTimeout> | undefined;
		const observer = new ResizeObserver(() => {
			clearTimeout(soon);
			soon = setTimeout(() => resize(box.clientWidth, box.clientHeight), RESIZE_AFTER_MS);
		});
		observer.observe(box);
		return () => {
			clearTimeout(soon);
			observer.disconnect();
		};
	}, []);

	const send = (input: Input) => {
		if (use !== undefined) void stream.overlap((ctx) => use.input(input, ctx));
	};
	const go = (step: Step) => {
		if (use !== undefined) action.run((ctx) => use.navigate(step, ctx));
	};
	/** A pointer's place in the page. */
	const placeOf = ({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }) => {
		const box = image.current?.getBoundingClientRect();
		if (box === undefined || box.width === 0) return undefined;
		const x = ((clientX - box.left) / box.width) * size.current.width;
		const y = ((clientY - box.top) / box.height) * size.current.height;
		return { x, y };
	};
	const point = (kind: "move" | "down" | "up", event: PointerEvent<HTMLDivElement>) => {
		const at = placeOf(event);
		if (at === undefined || use === undefined) return;
		if (kind === "move") {
			if (event.timeStamp - moved.current < MOVE_EVERY_MS) return;
			moved.current = event.timeStamp;
		}
		if (kind === "down") {
			event.currentTarget.setPointerCapture(event.pointerId);
			event.currentTarget.focus({ preventScroll: true });
		}
		const held = event.buttons & 1 ? "left" : event.buttons & 2 ? "right" : event.buttons & 4 ? "middle" : "none";
		send({
			kind,
			...at,
			button: kind === "move" ? held : (BUTTONS[event.button] ?? "none"),
			clicks: kind === "move" ? 0 : clicks.current.count(kind, event),
			modifiers: modifiersOf(event),
		});
	};
	const clicks = useRef(new Clicks());
	const wheel = useEffectEvent((event: WheelEvent) => {
		const at = placeOf(event);
		if (at === undefined || use === undefined) return;
		event.preventDefault();
		send({ kind: "wheel", ...at, dx: event.deltaX, dy: event.deltaY, modifiers: modifiersOf(event) });
	});
	useEffect(() => {
		const box = screen.current;
		// React's wheel listener is passive: the pane would scroll too.
		const listener = (event: WheelEvent) => wheel(event);
		box?.addEventListener("wheel", listener, { passive: false });
		return () => box?.removeEventListener("wheel", listener);
	}, []);

	const key = (kind: "keydown" | "keyup", event: KeyboardEvent<HTMLDivElement>) => {
		if (use === undefined || event.nativeEvent.isComposing || event.key === "Dead" || event.key === "Process") return;
		const command = event.metaKey || event.ctrlKey;
		const letter = event.key.toLowerCase();
		if (command && kind === "keydown" && letter === "c") {
			event.preventDefault();
			// The text is asked for inside the press: a browser lets a page write the clipboard only then.
			action.run(async (ctx) => {
				const text = await use.copy(ctx);
				if (text !== "") await navigator.clipboard.writeText(text);
			});
			return;
		}
		// Paste comes as its own event; the app's other shortcuts stay the app's.
		if (command && !["a", "z"].includes(letter)) return;
		event.preventDefault();
		event.stopPropagation();
		send({ kind, key: event.key, code: event.code, keyCode: event.keyCode, modifiers: modifiersOf(event) });
	};
	const paste = (event: ClipboardEvent<HTMLDivElement>) => {
		const text = event.clipboardData.getData("text/plain");
		event.preventDefault();
		if (text !== "") send({ kind: "text", text: text.slice(0, 100_000) });
	};

	const blank = page.url === "" || page.url === "about:blank";
	const spot = act === undefined || size.current.width === 0 ? undefined : act;
	return (
		<div className={styles.browser} data-fogtown-browser={page.status}>
			{page.tabs.length < 2 ? null : (
				<div className={styles.tabs}>
					{page.tabs.map(({ id, title, active }) => (
						<div data-on={active ? "" : undefined} key={id}>
							<button disabled={use === undefined} onClick={() => go({ kind: "tab", id })} type="button">
								{title}
							</button>
							<button
								aria-label={t("closeTab", title)}
								disabled={use === undefined}
								onClick={() => go({ kind: "tab", id, close: true })}
								type="button"
							>
								×
							</button>
						</div>
					))}
				</div>
			)}
			<div className={styles.bar}>
				{(["back", "forward", "reload"] as const).map((kind) => (
					<button
						aria-label={t(kind)}
						disabled={use === undefined || page.status !== "on"}
						key={kind}
						onClick={() => go({ kind })}
						title={t(kind)}
						type="button"
					>
						{kind === "back" ? "←" : kind === "forward" ? "→" : "↻"}
					</button>
				))}
				<form
					onSubmit={(event) => {
						event.preventDefault();
						if (typed !== undefined) go({ kind: "go", to: typed });
						setTyped(undefined);
						screen.current?.focus({ preventScroll: true });
					}}
				>
					<input
						aria-label={t("address")}
						autoCapitalize="off"
						autoComplete="off"
						disabled={use === undefined}
						onBlur={() => setTyped(undefined)}
						onChange={(event) => setTyped(event.target.value)}
						onFocus={(event) => event.target.select()}
						placeholder={t("address")}
						spellCheck={false}
						value={typed ?? (blank ? "" : page.url)}
					/>
				</form>
				{use === undefined ? null : (
					<button
						className={styles.drive}
						data-on={page.person ? "" : undefined}
						onClick={() => action.run((ctx) => use.drive({ person: !page.person }, ctx))}
						type="button"
					>
						{t(page.person ? "handBack" : "takeOver")}
					</button>
				)}
			</div>
			<i className={styles.loading} data-on={page.loading || page.status === "starting" ? "" : undefined} />
			{page.person ? <p className={styles.note}>{t("youDrive")}</p> : null}
			<ErrorLine text={page.problem ?? action.error ?? stream.error} />
			<div
				aria-label={t("screen", page.title || page.url)}
				className={styles.screen}
				onContextMenu={(event) => event.preventDefault()}
				onKeyDown={(event) => key("keydown", event)}
				onKeyUp={(event) => key("keyup", event)}
				onPaste={paste}
				onPointerDown={(event) => point("down", event)}
				onPointerMove={(event) => point("move", event)}
				onPointerUp={(event) => point("up", event)}
				ref={screen}
				role="application"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: it takes the page's keys.
				tabIndex={0}
			>
				<img alt="" draggable={false} hidden={!seen || blank} ref={image} />
				{seen && !blank ? null : (
					<p>
						{page.status === "failed" ? (
							<button onClick={() => action.run(async (ctx) => watch?.look({ first: true }, ctx))} type="button">
								{t("tryAgain")}
							</button>
						) : page.status === "on" && blank ? (
							t("startHere")
						) : (
							t("starting")
						)}
					</p>
				)}
				{spot === undefined ? null : (
					<span
						className={styles.act}
						key={spot.at}
						style={{
							insetInlineStart: `${(spot.x / size.current.width) * 100}%`,
							insetBlockStart: `${(spot.y / size.current.height) * 100}%`,
						}}
					>
						<i />
						{spot.text}
					</span>
				)}
			</div>
		</div>
	);
}

/** Counts a double and a triple click, which the page has to be told. */
class Clicks {
	#count = 0;
	#last = { at: 0, x: 0, y: 0 };

	count(kind: "down" | "up", event: PointerEvent): number {
		if (kind === "down") {
			const { timeStamp: at, clientX: x, clientY: y } = event;
			const near = at - this.#last.at < 400 && Math.hypot(x - this.#last.x, y - this.#last.y) < 5;
			this.#count = near ? Math.min(3, this.#count + 1) : 1;
			this.#last = { at, x, y };
		}
		return this.#count;
	}
}
