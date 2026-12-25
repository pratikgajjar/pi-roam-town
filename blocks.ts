// "pi blocks", ported from Sova's web/src/model/blocks.js: the seven four-square pieces, each with its own pastel, and the
// frames that move an agent's piece by its state. Pure, so the same agent looks the same everywhere.

export type Kind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
/** What an agent asks of the reader, as its piece shows it. */
export type BlockState = "working" | "needs" | "done";

export const PIECES: Record<Kind, readonly string[]> = {
	I: ["xxxx"],
	O: ["xx", "xx"],
	T: ["xxx", ".x."],
	S: [".xx", "xx."],
	Z: ["xx.", ".xx"],
	J: ["x..", "xxx"],
	L: ["..x", "xxx"],
};
const KINDS: readonly Kind[] = ["I", "O", "T", "S", "Z", "J", "L"];
export const PIECE_COLOR: Record<Kind, string> = {
	I: "var(--sova-sky)",
	O: "var(--sova-butter)",
	T: "var(--sova-bay)",
	S: "var(--sova-mint)",
	Z: "var(--sova-lav)",
	J: "var(--sova-blush)",
	L: "var(--sova-peach)",
};

/** Turns a piece a quarter clockwise. */
export function rot(map: readonly string[]): readonly string[] {
	return [...(map[0] ?? "")].map((_, x) =>
		map
			.map((row) => row[x])
			.reverse()
			.join(""),
	);
}

/** A stable 32-bit hash of a name. */
export function hash(name: string): number {
	let h = 0;
	for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	return h;
}

/** "#s-" and the last 7 of a session's id: the tag Sova names an agent by, and what its piece is drawn from. */
export const tagOf = (id: string): string => `#s-${id.slice(-7)}`;

/** The piece, turn and colour an agent gets from its tag. */
export function pieceOf(name: string): { readonly map: readonly string[]; readonly color: string } {
	const h = hash(name);
	const kind = KINDS[h % 7] ?? "O";
	let map = PIECES[kind];
	for (let i = 0; i < (h >>> 5) % 4; i++) map = rot(map);
	return { map, color: PIECE_COLOR[kind] };
}

/** One cell: a fill, `dot` a faint half cell (a trail). */
export type Cell = { readonly fill: string; readonly dot?: boolean };

/**
 * The board an agent's piece moves on at tick `t` (about 110 ms). Working: it drops in, walks and turns at each wall
 * with a fading trail. Needs you: it hops while a blush pulse runs out along the floor. Done: it sits still.
 */
export function frame(name: string, state: BlockState, cols: number, rows: number, t: number): (Cell | null)[][] {
	const grid: (Cell | null)[][] = Array.from({ length: rows }, () => Array<Cell | null>(cols).fill(null));
	const { map: first, color } = pieceOf(name);
	let map = first;
	const at = t + (hash(name) % 97) * 3;
	const width = () => map[0]?.length ?? 0;
	const put = (x: number, y: number, cell: Cell) => {
		const row = grid[y];
		if (row !== undefined && x >= 0 && x < cols) row[x] = cell;
	};
	const draw = (x: number, y: number, fill: string) => {
		map.forEach((row, dy) => {
			[...row].forEach((ch, dx) => {
				if (ch !== ".") put(x + dx, y + dy, { fill });
			});
		});
	};
	if (state === "working") {
		const step = Math.floor(at / 2);
		const span = Math.max(0, cols - width());
		const cycle = span * 2 || 1;
		const q = step % cycle;
		for (let i = 0; i < Math.floor(step / cycle) % 4; i++) map = rot(map);
		const x = Math.max(0, Math.min(cols - width(), q <= span ? q : cycle - q));
		const right = q < span;
		const land = rows - map.length;
		const y = q < 2 ? Math.max(0, land - (2 - q) * 2) : land;
		for (const trail of [1, 2])
			put(right ? x - trail : x + width() - 1 + trail, rows - 1, {
				fill: trail === 1 ? color : "var(--sova-work-t)",
				dot: true,
			});
		if (at % 5 === 0) put(right ? x - 1 : x + width(), Math.max(0, y - 1), { fill: "var(--sova-butter)" });
		draw(x, y, color);
		return grid;
	}
	const x = Math.floor((cols - width()) / 2);
	if (state === "needs") {
		const phase = at % 8;
		if (phase >= 3) {
			put(x - (phase - 1), rows - 1, { fill: "var(--sova-blush)" });
			put(x + width() - 1 + (phase - 1), rows - 1, { fill: "var(--sova-blush)" });
		}
		draw(x, Math.max(0, rows - map.length - (phase < 2 ? 1 : 0)), color);
		return grid;
	}
	draw(x, rows - map.length, "var(--sova-done-piece)");
	return grid;
}

/** Rows of cells as SVG paths, one per fill, their edges on whole pixels so neighbours meet with no seam. */
export function pathsOf(map: readonly string[], palette: Readonly<Record<string, string>>, unit: number) {
	const byFill = new Map<string, string>();
	map.forEach((row, y) => {
		[...row].forEach((ch, x) => {
			if (ch === "." || ch === " ") return;
			const fill = palette[ch] ?? ch;
			byFill.set(fill, (byFill.get(fill) ?? "") + cellPath(x, y, unit));
		});
	});
	return [...byFill].map(([fill, d]) => ({ fill, d }));
}

/** One whole cell as a path. */
export function cellPath(x: number, y: number, unit: number): string {
	const [x0, y0] = [Math.round(x * unit), Math.round(y * unit)];
	const [x1, y1] = [Math.round((x + 1) * unit), Math.round((y + 1) * unit)];
	return `M${x0} ${y0}H${x1}V${y1}H${x0}z`;
}
