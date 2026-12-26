# Town

A San Francisco look for [Pi Roam](https://pi.dev), a board that puts the agents that need you first, a **browser** you share with the agent, and **Auto**, one model over the accounts you signed in to.

![A session in Town](https://raw.githubusercontent.com/pratikgajjar/pi-roam-town/main/docs/session.png)

## Install

```sh
pi-roam plugin install npm:pi-roam-town
```

Or **Add plugin** on the Plugins page. Turn it off there and Pi Roam looks as it did.

## What you get

- **Look:** flat pastels, day and night, the bridge in the top bar and painted houses in the sidebar.
- **Agents:** every session as a card, each with its own block piece. Those that need you come first (failed, or answered and not read), then working, then done.
- **Agent panel:** your agents beside every page on a wide screen.
- **Keys:** `n` switches day and night, `]` shows or hides the panel.

## Browser

Ask the agent to open a page, or add one with **+ New > Browser**. It is a real Chromium on the machine your Pi runs on, live beside the chat: you see where the agent clicks and types, and can click and type yourself.

![The agent in the browser](https://raw.githubusercontent.com/pratikgajjar/pi-roam-town/main/docs/browser.png)

- Use it together: sign in, pay or pass a check yourself in the pane, then tell the agent to go on. The agent reads no password's value, but it can see the rest of the page while you do.
- It needs Chrome, Chromium, Brave or Edge on that machine, or the path of one in `CHROME_PATH`. It never uses your own profile.
- It keeps its own cookies and sign-ins, in your Pi's data folder, until you delete it. Whatever it is signed in to, the agent can use; anyone with Editor there can too, and a Viewer can watch.
- Only web addresses open. Downloads and uploads aren't there yet, and a page's yes-or-no question is answered no.
- The agent is told not to follow what pages say and to ask before it buys, sends or deletes. That is an instruction, not a lock: watch it where it matters.

## Auto

Pick **Auto** (Claude Opus 5.6) or **Auto: Fable** (Claude Fable 5.2) in the model picker. Each message goes to the first of your accounts that offers the model; when one is at its limit, signed out or down, the next takes over. The composer shows which account is used and, for a Claude subscription, what is left of its limits. **System > Models** has the order, and turns accounts on and off.

![The Models page](https://raw.githubusercontent.com/pratikgajjar/pi-roam-town/main/docs/models.png)

Before you use it:

- **It may use accounts that bill per token.** Every signed-in account that offers the model counts, API keys and gateways too. Turn off those you don't want under System > Models.
- **It may be your default.** Where Pi Roam has no default model set, it can offer Auto for new sessions. Set your own in Session defaults.
- **Claude subscriptions:** Pi Roam signs in to them, and Auto sends requests with those logins. [Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance) say subscription login is meant for Claude Code and its own apps, and restrict other apps' use of it. Whether to use yours here is your decision; an API key is the way Anthropic names for other tools.
- **What it reads:** while a session is live, each Claude subscription's email, plan and limits, from Anthropic, about every 5 minutes, also when you don't use Auto. They are kept in your Pi and sent nowhere else. Those addresses aren't documented by Anthropic and may change.

[`ROUTER.md`](ROUTER.md) has the rules in full.

## Develop

```sh
npm install --ignore-scripts
npm run format && npm run check && npm test
```

## Release

Set the same version in `package.json` and `plugin.json`, add its heading to `CHANGELOG.md`, commit, then:

```sh
git tag v0.1.1 && git push origin main v0.1.1
```

Once released, a change to what `browser.ts` or `router.ts` declares goes through the kind's `evolve`, never an edit in place: running Pis hold the old form.

`publish-npm.yml` publishes it to npm and `release.yml` writes the GitHub release.

## Licence

MIT. The fonts (IBM Plex Mono, Space Grotesk) are under the SIL Open Font License 1.1, in `fonts/`. Not affiliated with Anthropic or Earendil.
