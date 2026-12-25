// How many requests wait on the reader in Pi's Inbox (an agent asking for access, a sign-in): each needs them too.
import { RequestInbox } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";

const REVISION = ["revision"] as const;

/** The requests waiting in the person's Inbox, counted again at each change of it. */
export function useInboxCount(): number {
	const person = useMe()?.kind === "person";
	const hold = useHeld(RequestInbox, person ? {} : undefined, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [count, setCount] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision is what asks for the count again.
	useEffect(() => {
		if (held === undefined) return;
		let current = true;
		void overlap((ctx) => held.plain.count({}, ctx)).then((reply) => {
			if (current && reply.kind === "done") setCount(reply.value);
		});
		return () => {
			current = false;
		};
	}, [held, revision, overlap]);
	return count;
}
