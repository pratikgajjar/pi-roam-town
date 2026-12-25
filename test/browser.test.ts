// The browser's rules, and a real Chromium on a page of its own (skipped where none is installed).
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { addressOf } from "../address.ts";
import { Browsing } from "../browsing.ts";
import { findChromium } from "../chromium.ts";
import { downOf, pressOf } from "../keys.ts";

it("opens web addresses alone, and searches the rest", () => {
	assert.equal(addressOf("example.com/a"), "https://example.com/a");
	assert.equal(addressOf("localhost:5173"), "http://localhost:5173/");
	assert.equal(addressOf("example.com:8080"), "https://example.com:8080/");
	assert.match(addressOf("golden gate bridge") ?? "", /^https:\/\/duckduckgo\.com\/\?q=golden%20gate/);
	for (const other of ["file:///etc/passwd", "chrome://settings", "javascript:alert(1)", "data:text/html,x"])
		assert.equal(addressOf(other), undefined, other);
});

it("types a character, and never one with a shortcut", () => {
	assert.equal(downOf({ key: "a", code: "KeyA", keyCode: 65, modifiers: 0 }).text, "a");
	const all = downOf({ key: "a", code: "KeyA", keyCode: 65, modifiers: 4 });
	assert.equal(all.text, undefined);
	assert.deepEqual(all.commands, ["selectAll"]);
	assert.equal(pressOf("Enter")?.keyCode, 13);
	assert.equal(pressOf("Bogus"), undefined);
});

const PAGE = `<title>Shop</title><h1>Fog hats</h1><label>Name <input id=n></label><input type=password value=hunter2 aria-label=Secret>
<select aria-label=Size><option>Small<option>Large</select><button onclick="document.title='Sold to '+n.value+' '+document.querySelector('select').value">Buy</button>
<a href="/two" target=_blank>Two</a><button onclick="confirm('Sure?')">Ask</button>
<div style="position:relative"><button>Under</button><div style="position:absolute;inset:0;background:#fff">Lid</div></div>`;

it(
	"reads, types, chooses, clicks, follows a new tab and waits for a person",
	{ skip: findChromium() === undefined },
	async () => {
		const server = createServer((request, response) => {
			response.setHeader("content-type", "text/html");
			response.end(request.url === "/two" ? "<title>Second</title>Page two" : PAGE);
		}).listen(0, "127.0.0.1");
		await new Promise((resolve) => server.once("listening", resolve));
		const home = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
		const folder = await mkdtemp(join(tmpdir(), "fogtown-"));
		let pictures = 0;
		const acts: string[] = [];
		let kept = "";
		const browsing = new Browsing(folder, () => "", {
			state: () => {},
			frame: () => pictures++,
			act: ({ text }) => acts.push(text),
			at: (url) => {
				kept = url;
			},
		});
		try {
			await browsing.look(true);
			const page = await browsing.step({ kind: "go", to: home });
			assert.equal(page.title, "Shop");
			assert.match(page.text, /Fog hats/);
			assert.ok(!JSON.stringify(page).includes("hunter2"), "a password's value is never read");
			const refOf = (name: string) => page.elements.find((each) => each.name.startsWith(name))?.ref ?? -1;
			await browsing.step({ kind: "type", ref: refOf("Name"), text: "Karl" });
			await browsing.step({ kind: "choose", ref: refOf("Size"), option: "Large" });
			assert.equal((await browsing.step({ kind: "click", ref: refOf("Buy") })).title, "Sold to Karl Large");
			assert.ok(acts.includes("click Buy"));
			const asked = await browsing.step({ kind: "click", ref: refOf("Ask") });
			assert.match(asked.notes.join(), /confirm "Sure\?" was answered no/);
			await assert.rejects(browsing.step({ kind: "click", ref: refOf("Under") }), /covered by "Lid"/);
			await assert.rejects(browsing.step({ kind: "go", to: "file:///etc/passwd" }), /only http/);
			browsing.drive(true);
			await assert.rejects(browsing.read(), /a person is using/);
			browsing.drive(false);
			assert.equal((await browsing.step({ kind: "click", ref: refOf("Two") })).title, "Second");
			assert.ok(pictures > 0);
			assert.equal(kept, `${home}two`);
			assert.ok((await browsing.picture()).data.length > 1_000);
		} finally {
			await browsing.close();
			server.close();
			await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
		}
	},
);
