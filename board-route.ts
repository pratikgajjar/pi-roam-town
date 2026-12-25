// The app's piece of the address: nothing is every agent, `~needs`, `~working` and `~done` one state's, `~models` the
// model router.
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";
import type { Filter } from "./agents.ts";

export type BoardPage = Filter | "models";

const PAGES: readonly BoardPage[] = ["needs", "working", "done", "models"];

/** The segments of a page, for a link to it. */
export const segmentsOf = (page: BoardPage): readonly string[] => (page === "all" ? [] : [`~${page}`]);

export const boardRoute: RouteShape<BoardPage> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: "all", inner: [] };
		const value = PAGES.find((each) => `~${each}` === segments[0]);
		return value === undefined || segments.length > 1 ? undefined : { value, inner: [] };
	},
	format: segmentsOf,
};
