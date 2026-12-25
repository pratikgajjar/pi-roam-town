// Keys as Chrome's protocol takes them, from a person's key press and from the agent's key names. Pure.

export type KeyPress = {
	readonly key: string;
	readonly code: string;
	readonly keyCode: number;
	/** 1 Alt, 2 Ctrl, 4 Meta, 8 Shift. */
	readonly modifiers: number;
};

const NAMED: Readonly<Record<string, readonly [code: string, keyCode: number]>> = {
	Enter: ["Enter", 13],
	Tab: ["Tab", 9],
	Escape: ["Escape", 27],
	Backspace: ["Backspace", 8],
	Delete: ["Delete", 46],
	ArrowUp: ["ArrowUp", 38],
	ArrowDown: ["ArrowDown", 40],
	ArrowLeft: ["ArrowLeft", 37],
	ArrowRight: ["ArrowRight", 39],
	Home: ["Home", 36],
	End: ["End", 35],
	PageUp: ["PageUp", 33],
	PageDown: ["PageDown", 34],
	" ": ["Space", 32],
};
export const KEY_NAMES = Object.keys(NAMED).map((name) => (name === " " ? "Space" : name));

/** The agent's key: a name of `KEY_NAMES`, or one character. */
export function pressOf(name: string): KeyPress | undefined {
	const key = name === "Space" ? " " : name;
	const known = NAMED[key];
	if (known !== undefined) return { key, code: known[0], keyCode: known[1], modifiers: 0 };
	return [...key].length === 1 ? { key, code: "", keyCode: key.toUpperCase().charCodeAt(0), modifiers: 0 } : undefined;
}

/** What an editing shortcut does: headless Chrome has no menu that would do it. */
function commandsOf({ key, modifiers }: KeyPress): readonly string[] {
	if ((modifiers & 6) === 0) return [];
	switch (key.toLowerCase()) {
		case "a":
			return ["selectAll"];
		case "z":
			return [(modifiers & 8) === 0 ? "undo" : "redo"];
		default:
			return [];
	}
}

/** The down event of a press, with the text it types. */
export function downOf(press: KeyPress): Record<string, unknown> {
	const { key, code, keyCode, modifiers } = press;
	const text = key === "Enter" ? "\r" : [...key].length === 1 && (modifiers & 6) === 0 ? key : undefined;
	return {
		type: text === undefined ? "rawKeyDown" : "keyDown",
		key,
		code,
		modifiers,
		windowsVirtualKeyCode: keyCode,
		commands: commandsOf(press),
		...(text === undefined ? {} : { text, unmodifiedText: text }),
	};
}
export const upOf = ({ key, code, keyCode, modifiers }: KeyPress): Record<string, unknown> => ({
	type: "keyUp",
	key,
	code,
	modifiers,
	windowsVirtualKeyCode: keyCode,
});
