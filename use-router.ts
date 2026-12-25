// The router and the accounts it routes over, on the page.
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useSyncExternalStore } from "react";
import { Router, type RouterId } from "./router.ts";

const INFO = ["info"] as const;

/** The router's id and Pi's own, once both are known. */
export function useRouterThing() {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const workspace = pi.kind === "ready" && pi.held.data.info.present ? pi.held.data.info.workspace : undefined;
	const things = useThings(PI_WORKSPACE, { kind: Router });
	const thing = things.kind === "ready" ? (things.rows[0]?.thing as RouterId | undefined) : undefined;
	return { workspace, thing };
}

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	timer ??= setInterval(() => {
		for (const each of listeners) each();
	}, 1000);
	return () => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		clearInterval(timer);
		timer = undefined;
	};
}
/** The time in whole seconds, while something waits (`on`). */
export const useNow = (on: boolean): number =>
	useSyncExternalStore(on ? subscribe : () => () => {}, () => (on ? Math.floor(Date.now() / 1000) * 1000 : 0));
