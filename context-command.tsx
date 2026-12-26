// `/context` in a session's composer: offered in its `/` list, and opened, not sent, at Enter or Send.
import { Composer } from "@earendil-works/elanor-react";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { useCommand, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type ComposerButtonProps,
	type SideCommandsProps,
	type TextSourceProps,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useEffectEvent, useRef } from "react";
import { asksContext, ContextPane, OpenContext } from "./context-pane.ts";
import { messages } from "./messages.ts";

const NAME = "context";

export function ContextSource({ query, where, report }: TextSourceProps) {
	const { t } = useMessages(messages);
	const here = where.session !== undefined && where.conversation !== undefined;
	const hint = t("contextHint");
	useEffect(() => {
		const score = here ? rankLabel(query, NAME) : 0;
		report({
			query,
			items: score > 0 ? [{ key: NAME, label: NAME, hint, score, insert: `/${NAME}` }] : [],
			done: true,
		});
	}, [query, report, here, hint]);
	return null;
}

/** Draws nothing: it stands in the composer, and takes a send whose whole text is the command. */
export function ContextCommand({ where }: ComposerButtonProps) {
	const side = useSessionSide();
	const actions = Composer.useActions();
	const mark = useRef<HTMLSpanElement>(null);
	const taken = useEffectEvent((field: HTMLElement): boolean => {
		const parts = actions.getValue();
		const asked = parts.every((part) => typeof part === "string") && asksContext(parts.join(""));
		if (!asked || side === undefined || where.conversation === undefined) return false;
		field.focus();
		getSelection()?.selectAllChildren(field);
		// The field's own editing, as a person clearing it: undo brings the text back.
		document.execCommand("delete");
		side.open(ContextPane);
		return true;
	});
	useEffect(() => {
		const composer = mark.current?.closest("form") ?? mark.current?.closest("[data-composer]");
		if (composer == null) return;
		const field = () => composer.querySelector<HTMLElement>("[contenteditable=true]");
		const take = (event: Event) => {
			const editable = field();
			if (editable === null || !taken(editable)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		const onKey = (event: Event) => {
			const { key, shiftKey, isComposing } = event as KeyboardEvent;
			if (key === "Enter" && !shiftKey && !isComposing && event.target === field()) take(event);
		};
		const onClick = (event: Event) => {
			const button = (event.target as Element).closest("button");
			if (button !== null && button.type === "submit") take(event);
		};
		composer.addEventListener("keydown", onKey, { capture: true });
		composer.addEventListener("click", onClick, { capture: true });
		return () => {
			composer.removeEventListener("keydown", onKey, { capture: true });
			composer.removeEventListener("click", onClick, { capture: true });
		};
	}, []);
	return <span hidden ref={mark} />;
}

export function ContextCommands({ open }: SideCommandsProps<undefined>) {
	useCommand(OpenContext, () => open());
	return null;
}
