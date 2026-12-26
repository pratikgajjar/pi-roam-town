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
import { ContextPane, type ContextTab, contextAsked, OpenContext } from "./context-pane.ts";
import { messages } from "./messages.ts";

const COMMANDS = ["context", "context injections"] as const;

export function ContextSource({ query, where, report }: TextSourceProps) {
	const { t } = useMessages(messages);
	const here = where.session !== undefined && where.conversation !== undefined;
	const usage = t("contextHint");
	const injections = t("injectionsHint");
	useEffect(() => {
		const items = COMMANDS.flatMap((label) => {
			const score = here ? rankLabel(query, label) : 0;
			const hint = label === "context" ? usage : injections;
			return score > 0 ? [{ key: label, label, hint, score, insert: `/${label}` }] : [];
		});
		report({ query, items, done: true });
	}, [query, report, here, usage, injections]);
	return null;
}

/** Draws nothing: it stands in the composer, and takes a send whose whole text is the command. */
export function ContextCommand({ where }: ComposerButtonProps) {
	const side = useSessionSide();
	const actions = Composer.useActions();
	const mark = useRef<HTMLSpanElement>(null);
	const taken = useEffectEvent((field: HTMLElement): boolean => {
		const parts = actions.getValue();
		const tab = parts.every((part) => typeof part === "string") ? contextAsked(parts.join("")) : undefined;
		if (tab === undefined || side === undefined || where.conversation === undefined) return false;
		field.focus();
		getSelection()?.selectAllChildren(field);
		// The field's own editing, as a person clearing it: undo brings the text back.
		document.execCommand("delete");
		side.open(ContextPane, tab);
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

export function ContextCommands({ open }: SideCommandsProps<ContextTab>) {
	useCommand(OpenContext, () => open("usage"));
	return null;
}
