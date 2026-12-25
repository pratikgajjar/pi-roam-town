# Model router

`auto/default` serves `claude-opus-5-6` and `auto/fable` serves `claude-fable-5-2`, over every model provider signed in to Pi that lists the model. Pick **Auto** or **Auto: Fable** in the model picker; System > Models shows and changes the accounts.

- A conversation stays on its account for 55 minutes after an answer, while the prompt cache is warm. The router keeps the last 100 conversations' accounts, so a restart doesn't lose it. Otherwise the order on the Models page counts.
- An account that refuses before answering is held off for every session, and the next one gets the same request: `limit` (15 min), `login` (60 min), `busy` (1 min), or as long as the refusal says, a week at most.
- An answer that breaks off after content fails. Its account is held off, so the agent's own retry goes to the next one.
- A request's own fault (400, too long, content refused) is returned as it is, and holds nothing.

## Who serves, and what is left

The composer shows the account the conversation's next message goes to (marked `next:` until it has served; the one picked, without Auto) and what is left of the limit that model meets first. System > Models shows each account's email, plan and limits.

- Claude subscriptions only: an API key, Radius and others have no such limits here.
- A live session's worker reads `/api/oauth/usage` and `/api/oauth/profile` with the account's own login, about every 5 minutes for all sessions together. With no live session the numbers stay as last read; the page says when. Anthropic doesn't document these two addresses, so they may change.
- The router keeps the answers, never a login. Only people with Editor on the router see emails and limits.
- The numbers don't route: an account is skipped once it refuses.

Rules: `routes.ts`, `usage.ts`. Thing: `router.ts`, `router-server.ts`. Requests: `router-worker.ts`, `usage-worker.ts`. Page: `models-page.tsx`, `serving-chip.tsx`.
