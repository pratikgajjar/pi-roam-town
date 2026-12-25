// Pictures made of blocks: a still map, and an agent's piece moving on its board.
import { useMemo, useSyncExternalStore } from "react";
import { type BlockState, cellPath, frame, pathsOf } from "./blocks.ts";

// One clock for every moving board, so they step together and cost one timer. It runs only while one is on screen and
// the tab is visible, and never under reduced motion.
let tick = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	if (timer === undefined && !matchMedia("(prefers-reduced-motion: reduce)").matches)
		timer = setInterval(() => {
			if (document.hidden) return;
			tick++;
			for (const each of listeners) each();
		}, 110);
	return () => {
		listeners.delete(listener);
		if (listeners.size > 0 || timer === undefined) return;
		clearInterval(timer);
		timer = undefined;
	};
}
const never = () => () => {};
const now = () => tick;
const still = () => 0;

/** The shared clock; `moving` false: 0, and no timer kept for it. */
export function useTick(moving = true): number {
	return useSyncExternalStore(moving ? subscribe : never, moving ? now : still);
}

/** A picture: rows of characters, each a cell of `unit` px, `palette` naming each character's fill. Decorative. */
export function Blocks({
	map,
	palette,
	unit = 4,
	className,
}: {
	readonly map: readonly string[];
	readonly palette: Readonly<Record<string, string>>;
	readonly unit?: number;
	readonly className?: string | undefined;
}) {
	const paths = useMemo(() => pathsOf(map, palette, unit), [map, palette, unit]);
	const width = Math.round(Math.max(...map.map((row) => row.length)) * unit);
	const height = Math.round(map.length * unit);
	return (
		<svg
			aria-hidden="true"
			className={className}
			height={height}
			shapeRendering="crispEdges"
			viewBox={`0 0 ${width} ${height}`}
			width={width}
		>
			{paths.map(({ fill, d }) => (
				<path d={d} fill={fill} key={fill} />
			))}
		</svg>
	);
}

/** An agent's piece on its board, moving by its state. Decorative: the words beside it say the state. */
export function Board({
	name,
	state,
	cols = 5,
	rows = 4,
	unit = 8,
}: {
	readonly name: string;
	readonly state: BlockState;
	readonly cols?: number;
	readonly rows?: number;
	readonly unit?: number;
}) {
	const t = useTick(state !== "done");
	const cells = new Map<string, { fill: string; dot: boolean; d: string }>();
	frame(name, state, cols, rows, t).forEach((row, y) => {
		row.forEach((cell, x) => {
			if (cell === null) return;
			const dot = cell.dot === true;
			const key = `${cell.fill}${dot ? "~" : ""}`;
			const path = cells.get(key) ?? { fill: cell.fill, dot, d: "" };
			path.d += dot
				? `M${x * unit + unit / 4} ${y * unit + unit / 4}h${unit / 2}v${unit / 2}h${-unit / 2}z`
				: cellPath(x, y, unit);
			cells.set(key, path);
		});
	});
	return (
		<svg
			aria-hidden="true"
			height={rows * unit}
			shapeRendering="crispEdges"
			style={{ flex: "none" }}
			viewBox={`0 0 ${cols * unit} ${rows * unit}`}
			width={cols * unit}
		>
			{[...cells].map(([key, { fill, dot, d }]) => (
				<path d={d} fill={fill} key={key} opacity={dot ? 0.8 : 1} />
			))}
		</svg>
	);
}
