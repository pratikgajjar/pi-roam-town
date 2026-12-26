# Town

A San Francisco look for [Pi Roam](https://pi.dev), with a browser you share with your agent and models that keep working when an account doesn't.

![Town in 28 seconds: the agent works in the browser, a person joins in, and the next account answers when one hits its limit](https://raw.githubusercontent.com/pratikgajjar/pi-roam-town/main/docs/demo.gif)

```sh
pi-roam plugin install npm:pi-roam-town
```

## What you get

- **Agents:** every session as a card, those that need you first.
- **Browser:** a real Chromium beside the chat. Ask the agent to open a page, or use **+ New > Browser**. You both click and type in it. It has its own profile: log in once and it stays logged in. Needs Chrome, Chromium, Brave or Edge.
- **Auto:** fault-tolerant models. Pick **Auto** (Opus) or **Auto: Fable**; when an account hits a limit or goes down, the next one answers in the same turn. The composer shows who is serving and what is left.
- **Context:** type `/context` to see what fills the window, and open any piece to read it. `/context injections` shows the prompt, files, skills and tools nobody typed. After [pi-context-view](https://github.com/dimk90/pi-context-view).
- **Look:** flat pastels, day and night. `n` switches them, `]` hides the agent panel.

Auto uses every signed-in account that offers the model. Order them or turn them off in **System > Models**.

How Auto decides: [ROUTER.md](ROUTER.md).

## Develop

```sh
npm install --ignore-scripts
npm run check && npm test
```

To release, bump the version in `package.json` and `plugin.json`, add it to `CHANGELOG.md`, and push a `v*` tag.

MIT. Fonts are SIL OFL 1.1.
