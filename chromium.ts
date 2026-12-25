// A Chromium of its own on the server's machine, driven over a private pipe (Chrome's DevTools protocol): no port is
// open, so no other program reaches it, and it ends when the pipe does.
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";

export type CdpEvent = {
	readonly method: string;
	readonly params: Record<string, unknown>;
	readonly sessionId?: string;
};
type Answer = {
	readonly resolve: (value: never) => void;
	readonly reject: (error: Error) => void;
	readonly timer: NodeJS.Timeout;
};

const ANSWER_MS = 20_000;
const CLOSE_MS = 3_000;

/** The browsers looked for, the first found used; `CHROME_PATH` names another. */
function candidates(): readonly string[] {
	const named = process.env.CHROME_PATH;
	const apps = ["Google Chrome", "Chromium", "Brave Browser", "Microsoft Edge"].flatMap((name) =>
		["/Applications", join(homedir(), "Applications")].map(
			(folder) => `${folder}/${name}.app/Contents/MacOS/${name}`,
		),
	);
	const linux = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"].flatMap(
		(name) => [`/usr/bin/${name}`, `/usr/local/bin/${name}`, `/snap/bin/${name}`],
	);
	const windows = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].flatMap(
		(folder) =>
			folder === undefined
				? []
				: [
						join(folder, "Google/Chrome/Application/chrome.exe"),
						join(folder, "Microsoft/Edge/Application/msedge.exe"),
					],
	);
	return [
		...(named === undefined ? [] : [named]),
		...(process.platform === "darwin" ? apps : process.platform === "win32" ? windows : linux),
	];
}
export const findChromium = (): string | undefined => candidates().find((path) => existsSync(path));

export class Chromium {
	readonly #child: ChildProcess;
	readonly #answers = new Map<number, Answer>();
	readonly #exited: Promise<void>;
	#next = 0;
	#open = true;

	private constructor(child: ChildProcess, heard: (event: CdpEvent) => void, ended: () => void) {
		this.#child = child;
		this.#exited = new Promise((resolve) => {
			const end = () => {
				if (!this.#open) return;
				this.#open = false;
				for (const { reject, timer } of this.#answers.values()) {
					clearTimeout(timer);
					reject(new Error("the browser closed"));
				}
				this.#answers.clear();
				ended();
				resolve();
			};
			child.once("exit", end);
			child.once("error", end);
		});
		(child.stdio[3] as Writable).on("error", () => {});
		const parts: Buffer[] = [];
		(child.stdio[4] as Readable).on("data", (chunk: Buffer) => {
			let rest = chunk;
			for (let at = rest.indexOf(0); at >= 0; at = rest.indexOf(0)) {
				parts.push(rest.subarray(0, at));
				this.#take(JSON.parse(Buffer.concat(parts.splice(0)).toString("utf8")), heard);
				rest = rest.subarray(at + 1);
			}
			if (rest.length > 0) parts.push(rest);
		});
	}

	static async start(folder: string, heard: (event: CdpEvent) => void, ended: () => void): Promise<Chromium> {
		const program = findChromium();
		if (program === undefined)
			throw new Error("no Chrome, Chromium, Brave or Edge found: install one, or name it in CHROME_PATH");
		await mkdir(folder, { recursive: true, mode: 0o700 });
		const child = spawn(
			program,
			[
				"--headless=new",
				"--remote-debugging-pipe",
				`--user-data-dir=${folder}`,
				"--no-first-run",
				"--no-default-browser-check",
				"--hide-crash-restore-bubble",
				"--mute-audio",
				"about:blank",
			],
			{ stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true },
		);
		const chromium = new Chromium(child, heard, ended);
		await chromium.send("Browser.getVersion");
		return chromium;
	}

	send<T = Record<string, unknown>>(
		method: string,
		params: Record<string, unknown> = {},
		sessionId?: string,
	): Promise<T> {
		if (!this.#open) return Promise.reject(new Error("the browser closed"));
		const id = ++this.#next;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.#answers.delete(id);
				reject(new Error(`the browser did not answer ${method}`));
			}, ANSWER_MS);
			this.#answers.set(id, { resolve, reject, timer });
			(this.#child.stdio[3] as Writable).write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
		});
	}

	async close(): Promise<void> {
		if (this.#open) this.send("Browser.close").catch(() => {});
		const kill = setTimeout(() => this.#child.kill("SIGKILL"), CLOSE_MS);
		await this.#exited;
		clearTimeout(kill);
	}

	#take(
		message: { id?: number; error?: { message: string }; result?: unknown } & Partial<CdpEvent>,
		heard: (event: CdpEvent) => void,
	): void {
		if (message.id === undefined) {
			heard(message as CdpEvent);
			return;
		}
		const answer = this.#answers.get(message.id);
		if (answer === undefined) return;
		this.#answers.delete(message.id);
		clearTimeout(answer.timer);
		if (message.error === undefined) answer.resolve(message.result as never);
		else answer.reject(new Error(message.error.message));
	}
}
