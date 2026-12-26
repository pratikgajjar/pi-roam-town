// What a conversation's next request holds: a map of the window in blocks, each kind with its share, and every piece to
// open, read and copy.
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { type Access, ErrorLine, useAction, useHeld, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react";
import { ContextRead, type Report } from "./context-read.ts";
import { cellsOf, KINDS, type Kind } from "./context-report.ts";
import styles from "./context-view.module.css";
import { messages } from "./messages.ts";

const NO_READ = [] as const;
const MODEL = ["model"] as const;
const ACTIVITY = ["activity"] as const;
const CELLS = 200;
/** How often it is read again while a run works. */
const AGAIN_MS = 3_000;
/** Loading this long means more than a slow start. */
const LONG_MS = 8_000;
/** Rows of a kind shown at first: the largest or the newest. */
const SHOWN = 60;

const COLOR: Record<Kind, string> = {
	prompt: "var(--sova-lav)",
	memory: "var(--sova-sky)",
	skills: "var(--sova-mint)",
	tools: "var(--sova-bay)",
	user: "var(--sova-peach)",
	text: "var(--sova-butter)",
	thinking: "color-mix(in srgb, var(--sova-lav), var(--sova-ink) 30%)",
	calls: "color-mix(in srgb, var(--sova-bay), var(--sova-ink) 30%)",
	output: "var(--sova-blush)",
	summary: "color-mix(in srgb, var(--sova-mint), var(--sova-ink) 30%)",
};
/** What every request starts with, typed by nobody. */
const UNSEEN: readonly Kind[] = ["prompt", "memory", "skills", "tools"];
/** Kinds whose pieces are many of one name each: shown by name first. */
const NAMED: readonly Kind[] = ["calls", "output"];

type Piece = Report["pieces"][number];
type Reader = Access<typeof ContextRead, "configure">;
const sum = (pieces: readonly Piece[]) => pieces.reduce((total, { tokens }) => total + tokens, 0);
const short = (tokens: number) =>
	tokens < 1_000
		? String(tokens)
		: tokens < 999_500
			? `${(tokens / 1_000).toFixed(tokens < 99_500 ? 1 : 0)}K`
			: `${(tokens / 1_000_000).toFixed(2)}M`;
const fill = (color: string) => ({ "--fill": color }) as CSSProperties;

export function ContextView({ session, conversation }: SidePartProps<undefined>) {
	const { t } = useMessages(messages);
	const hold = useHeld(ContextRead, { session }, NO_READ);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "loading") return <Waiting />;
	const reader = hold.kind === "ready" ? hold.held.can.configure : undefined;
	if (reader === undefined) return <p className={styles.note}>{t("contextDenied")}</p>;
	return <Loaded conversation={conversation} key={conversation} reader={reader} session={session} />;
}

/** Loading; past a while, that the page may be older than the plugin, which only a reload mends. */
function Waiting() {
	const { t } = useMessages(messages);
	const [long, setLong] = useState(false);
	useEffect(() => {
		const late = setTimeout(() => setLong(true), LONG_MS);
		return () => clearTimeout(late);
	}, []);
	return (
		<div className={styles.note} data-town-context="waiting">
			<p>{t(long ? "contextStale" : "loading")}</p>
			{long ? (
				<button className={styles.copy} onClick={() => location.reload()} type="button">
					{t("reloadPage")}
				</button>
			) : null}
		</div>
	);
}

function Loaded({
	session,
	conversation,
	reader,
}: {
	readonly session: SidePartProps<undefined>["session"];
	readonly conversation: ConversationKey;
	readonly reader: Reader;
}) {
	const { t } = useMessages(messages);
	const { overlap, error } = useAction(reader);
	const [report, setReport] = useState<Report>();
	const [opened, setOpened] = useState<Piece>();
	const work = useWorkspace(session, ACTIVITY);
	const activity = work.kind === "ready" ? work.held.data.activity : undefined;
	const working = activity !== undefined && markOf({ ...activity, marks: {} }) === "working";
	// Read at once, again while a run works, one after another, and once more when it ends.
	useEffect(() => {
		let current = true;
		let next: ReturnType<typeof setTimeout> | undefined;
		const read = async () => {
			if (document.visibilityState === "visible") {
				const answer = await overlap((ctx) => reader.report({ conversation }, ctx));
				if (current && answer.kind === "done") setReport(answer.value);
			}
			if (current && working) next = setTimeout(() => void read(), AGAIN_MS);
		};
		void read();
		return () => {
			current = false;
			clearTimeout(next);
		};
	}, [reader, conversation, overlap, working]);

	const choice = useHeld(ConversationChoice, { session, conversation }, MODEL);
	const models = useSessionModels(session, "own");
	const chosen = choice.kind === "ready" ? choice.held.data.model : null;
	const size =
		models.kind === "ready" && chosen !== null
			? models.rows
					.find(({ provider }) => provider === chosen.provider)
					?.models.find(({ model }) => model === chosen.model)?.contextWindow
			: undefined;

	const byKind = useMemo(
		() =>
			KINDS.map((kind) => ({ kind, pieces: report?.pieces.filter((piece) => piece.kind === kind) ?? [] })).filter(
				({ pieces }) => pieces.length > 0,
			),
		[report],
	);
	if (report === undefined) return error === undefined ? <Waiting /> : <ErrorLine text={error} />;
	if (opened !== undefined)
		return (
			<PieceText conversation={conversation} onBack={() => setOpened(undefined)} piece={opened} reader={reader} />
		);
	const total = sum(report.pieces);
	return (
		<div className={styles.view} data-town-context="">
			<ErrorLine text={error} />
			<WindowMap byKind={byKind} counted={report.counted} reserve={report.reserve} size={size} total={total} />
			<Copy
				label={t("copyPrompt")}
				load={(ctx) => reader.copy({ conversation, kinds: [...UNSEEN] }, ctx)}
				reader={reader}
			/>
			{byKind.map(({ kind, pieces }) => (
				<KindRow
					copy={
						<Copy
							label={t("copy")}
							load={(ctx) => reader.copy({ conversation, kinds: [kind] }, ctx)}
							reader={reader}
						/>
					}
					key={kind}
					kind={kind}
					onOpen={setOpened}
					pieces={pieces}
					total={total}
				/>
			))}
			<p className={styles.lead}>{t(report.counted === null ? "allEstimated" : "estimateLine")}</p>
		</div>
	);
}

function WindowMap({
	byKind,
	counted,
	reserve,
	size,
	total,
}: {
	readonly byKind: readonly { readonly kind: Kind; readonly pieces: readonly Piece[] }[];
	readonly counted: number | null;
	readonly reserve: number;
	readonly size: number | undefined;
	readonly total: number;
}) {
	const { t } = useMessages(messages);
	const [fit, setFit] = useState(false);
	const used = counted ?? total;
	const totals = byKind.map(({ kind, pieces }) => ({ kind, tokens: sum(pieces) }));
	// Fitted, the pieces alone fill the map: a window hardly used shows its make-up too.
	const whole = fit || size === undefined;
	const cells = cellsOf(totals, whole ? total : size, whole ? 0 : reserve, CELLS);
	const seen: Record<string, number> = {};
	return (
		<div className={styles.usage}>
			<div className={styles.figures}>
				<b>{size === undefined ? short(used) : `${short(used)} / ${short(size)}`}</b>
				{size === undefined ? null : (
					<span>{t("contextLeft", `${((used / size) * 100).toFixed(1)}%`, short(Math.max(0, size - used)))}</span>
				)}
				{size === undefined ? null : (
					<button onClick={() => setFit(!fit)} type="button">
						{t(fit ? "wholeWindow" : "fitMap")}
					</button>
				)}
			</div>
			<div aria-hidden="true" className={styles.map}>
				{cells.map((cell) => {
					seen[cell] = (seen[cell] ?? 0) + 1;
					const color = cell === "free" || cell === "reserve" ? undefined : fill(COLOR[cell]);
					return <i data-cell={cell} key={`${cell}${seen[cell]}`} style={color} />;
				})}
			</div>
			{whole || reserve === 0 ? null : <p className={styles.lead}>{t("reserveLine", short(reserve))}</p>}
		</div>
	);
}

/** Copies what `load` answers. The write starts inside the press, its text to come: a browser allows it only then. */
function Copy({
	label,
	load,
	reader,
}: {
	readonly label: string;
	readonly load: (ctx: Parameters<Reader["copy"]>[1]) => Promise<string>;
	readonly reader: Reader;
}) {
	const { t } = useMessages(messages);
	const { overlap } = useAction(reader);
	const [said, setSaid] = useState<"copied" | "copyFailed">();
	useEffect(() => {
		if (said === undefined) return;
		const over = setTimeout(() => setSaid(undefined), 2_000);
		return () => clearTimeout(over);
	}, [said]);
	const copy = () => {
		const text = overlap(load).then((answer) => {
			if (answer.kind !== "done") throw new Error("not read");
			return new Blob([answer.value], { type: "text/plain" });
		});
		navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]).then(
			() => setSaid("copied"),
			() => setSaid("copyFailed"),
		);
	};
	return (
		<button className={styles.copy} onClick={copy} type="button">
			{said === undefined ? label : t(said)}
		</button>
	);
}

function KindRow({
	copy,
	kind,
	pieces,
	total,
	onOpen,
}: {
	readonly copy: ReactNode;
	readonly kind: Kind;
	readonly pieces: readonly Piece[];
	readonly total: number;
	readonly onOpen: (piece: Piece) => void;
}) {
	const { t } = useMessages(messages);
	const tokens = sum(pieces);
	return (
		<details className={styles.kind} data-kind={kind} style={fill(COLOR[kind])}>
			<summary>
				<i />
				<b>{t(kind)}</b>
				<span>{pieces.length}</span>
				<span>{short(tokens)}</span>
				<span>{((tokens / total) * 100).toFixed(1)}%</span>
			</summary>
			{copy}
			{NAMED.includes(kind) ? <Names onOpen={onOpen} pieces={pieces} /> : <Pieces onOpen={onOpen} pieces={pieces} />}
		</details>
	);
}

/** Calls and outputs, by their tool. */
function Names({ pieces, onOpen }: { readonly pieces: readonly Piece[]; readonly onOpen: (piece: Piece) => void }) {
	const names = [...new Set(pieces.map(({ label }) => label))]
		.map((name) => ({ name, own: pieces.filter(({ label }) => label === name) }))
		.sort((a, b) => sum(b.own) - sum(a.own));
	return names.map(({ name, own }) => (
		<details className={styles.name} key={name}>
			<summary>
				<b>{name}</b>
				<span>{own.length}</span>
				<span>{short(sum(own))}</span>
			</summary>
			<Pieces onOpen={onOpen} pieces={own} />
		</details>
	));
}

function Pieces({ pieces, onOpen }: { readonly pieces: readonly Piece[]; readonly onOpen: (piece: Piece) => void }) {
	const { t } = useMessages(messages);
	const [all, setAll] = useState(false);
	const sorted = useMemo(() => [...pieces].sort((a, b) => b.tokens - a.tokens), [pieces]);
	const timed = pieces.some(({ at }) => at !== null);
	return (
		<div className={styles.pieces}>
			{(all ? sorted : sorted.slice(0, SHOWN)).map((piece) => (
				<button key={piece.id} onClick={() => onOpen(piece)} type="button">
					<span>{timed ? piece.start || piece.label : piece.label}</span>
					<span>{short(piece.tokens)}</span>
				</button>
			))}
			{all || sorted.length <= SHOWN ? null : (
				<button onClick={() => setAll(true)} type="button">
					{t("showAll", sorted.length)}
				</button>
			)}
		</div>
	);
}

/** One piece, whole, as the model reads it. */
function PieceText({
	piece,
	conversation,
	reader,
	onBack,
}: {
	readonly piece: Piece;
	readonly conversation: ConversationKey;
	readonly reader: Reader;
	readonly onBack: () => void;
}) {
	const { t } = useMessages(messages);
	const { overlap, error } = useAction(reader);
	const [text, setText] = useState<string | null>();
	useEffect(() => {
		let current = true;
		void overlap((ctx) => reader.text({ conversation, id: piece.id }, ctx)).then((answer) => {
			if (current && answer.kind === "done") setText(answer.value);
		});
		return () => {
			current = false;
		};
	}, [overlap, reader, conversation, piece.id]);
	return (
		<div className={styles.view} data-town-context="piece">
			<div className={styles.tabs}>
				<button onClick={onBack} type="button">
					← {t("back")}
				</button>
				<Copy
					label={t("copy")}
					load={async (ctx) => (await reader.text({ conversation, id: piece.id }, ctx)) ?? ""}
					reader={reader}
				/>
			</div>
			<header className={styles.head} style={fill(COLOR[piece.kind])}>
				<i />
				<b>{piece.label}</b>
				<span>
					{[t(piece.kind), short(piece.tokens), ...(piece.at === null ? [] : [t("cameAt", piece.at)])].join(" · ")}
				</span>
			</header>
			<ErrorLine text={error} />
			{text === undefined ? (
				error === undefined ? (
					<p className={styles.lead}>{t("loading")}</p>
				) : null
			) : (
				<pre>{text === null ? t("pieceGone") : text === "" ? t("pieceHidden") : text}</pre>
			)}
		</div>
	);
}
