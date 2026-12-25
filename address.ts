// What a typed address opens: web pages alone. Pure.

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.local(host)?)(:\d+)?([/?#]|$)/i;

/** The address `typed` means: as given, with its scheme added, or a search; `undefined` for any other scheme. */
export function addressOf(typed: string): string | undefined {
	const text = typed.trim();
	if (text === "" || text === "about:blank") return "about:blank";
	if (/^https?:\/\//i.test(text)) return URL.canParse(text) ? new URL(text).href : undefined;
	if (LOCAL.test(text)) return URL.canParse(`http://${text}`) ? new URL(`http://${text}`).href : undefined;
	if (/^[a-z][a-z\d+.-]*:(?!\d)/i.test(text)) return undefined;
	const host = /^[^\s/?#]+\.[a-z\d-]{2,}(:\d+)?([/?#]|$)/i.test(text) && URL.canParse(`https://${text}`);
	return host ? new URL(`https://${text}`).href : `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
}
