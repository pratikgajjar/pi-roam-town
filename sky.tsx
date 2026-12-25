// The Golden Gate behind the top bar with a few block clouds drifting beside it. Decorative.

import { Blocks } from "./blocks-view.tsx";
import { BRIDGE } from "./bridge-map.ts";
import styles from "./shell.module.css";

const PALETTE = {
	w: "var(--sf-light)",
	u: "var(--sf-shore)",
	r: "var(--sf-steel)",
	s: "var(--sf-cable)",
	f: "var(--sf-fog)",
	q: "var(--sf-road)",
	3: "var(--sf-water)",
	4: "var(--sf-land)",
	h: "var(--sf-grass)",
	c: "var(--sf-tree)",
	k: "var(--sf-trunk)",
	y: "var(--sf-line)",
};
const CLOUD = { f: "var(--sf-cloud)" };
const CLOUDS = [
	["....ffff......", "..ffffffff....", ".ffffffffffff.", "ffffffffffffff"],
	["...fff...", ".fffffff.", "fffffffff"],
] as const;

export function Sky() {
	return (
		<div aria-hidden="true" className={styles.sky}>
			{CLOUDS.map((map) => (
				<span className={styles.cloud} key={map.length}>
					<Blocks map={map} palette={CLOUD} unit={5} />
				</span>
			))}
			<Blocks map={BRIDGE} palette={PALETTE} unit={5} />
		</div>
	);
}
