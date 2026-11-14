# Supplier chat realtime

Implemented on 2026-11-14 using ASP.NET Core 8 SignalR and the existing SQL Server chat tables.

## Behavior

- One authenticated SignalR connection per browser tab, shared by the full inbox and compact chat.
- Hub endpoint: `/api/v1/chat/hub`. Vite proxies `/api` with WebSocket support.
- New messages and receipt changes emit `ConversationChanged` with only the conversation id. Clients fetch authorized history immediately. Message text remains in SQL Server and is never broadcast to arbitrary hub groups.
- Existing REST send endpoint and request keys remain authoritative and idempotent. Retrying a send after a lost HTTP response does not insert another message.
- Reconnection retries automatically, refreshes expiring access tokens, restores conversation subscriptions and fetches latest history. Drafts and request keys survive reconnects. HTTP polling every eight seconds is a fallback only while SignalR is unavailable.
- `TypingChanged` events are throttled; the client expires a typing indicator after five seconds. Blur, send and closing the active view stop typing.
- Online presence includes the supplier owner and accepted, active sales staff. A user remains online while another tab is connected. Stale heartbeats expire after 70 seconds; active watchers refresh presence every 25 seconds. Presence and typing are transient.
- Persisted delivery/read watermarks are shared by the buyer side and supplier side. Read implies delivered. SQL writes use the existing chat transaction lock and never move watermarks backwards.
- A recipient receiving history acknowledges delivery. Read acknowledgments require the thread to be open, the document visible and focused, and the message log at its bottom. A minimized widget and a reader viewing older messages do not acknowledge new messages as read.
- Sender bubbles show Sent / Delivered / Read. Chat notification badges refresh on realtime changes. All surfaces retain VYGO colors.

## Authorization

- Hub requires an authenticated Buyer or Seller. JWT query tokens are accepted only at the exact hub endpoint for browser WebSocket/SSE support.
- SQL-backed session validation runs at connect and on every hub invocation, including heartbeat. Connections close at token expiry and reconnect with a refreshed token.
- Conversation access is rechecked for every watch, typing and receipt operation. Presence also rechecks sales staff membership.
- The previous buyer-first/received-RFQ rules remain in force. Guessing a conversation id does not grant access, typing or presence.

## Database and startup

Migration `AddSupplierChatReceipts` adds `BuyerDeliveredThrough`, `BuyerReadThrough`, `SellerDeliveredThrough`, and `SellerReadThrough`, all defaulting to zero, without rewriting message history.

Restart the API from Visual Studio after building the changes. No second API process is needed. Restart the frontend development server if it has not reloaded the changed Vite proxy/dependencies.

The current presence registry and SignalR connection routing are for a single API instance. Before deploying multiple API replicas, add a shared SignalR backplane/service and shared presence storage; SQL Server already holds durable messages and receipts. A production reverse proxy must forward WebSocket upgrades for the hub path. Keep bearer-token query strings out of proxy/request logs; the existing ASP.NET Core request log level is Warning.

## Verification

- 118 backend tests pass: supplier chat, real SignalR WebSockets in TestServer, authentication and sales workflow.
- WebSocket tests cover buyer-first access, private invalidations, two-way typing, online/offline with multiple tabs, SQL read receipts, unrelated users, revoked staff and revoked sessions.
- SQL receipt tests cover concurrent updates, older acknowledgments, both parties, invalid/cross-conversation ids and unauthorized callers.
- Browser checks use the actual SignalR JavaScript client with mock WebSocket/API transport, without sending real messages: delivery vs reading, new messages without polling, typing, presence, receipt updates, reconnection with draft preservation, scrolling older history and minimizing/reopening the widget. Desktop and mobile screenshots are in `.local/chat-realtime-*.png`.
- `npm run build` passes. Existing bundle-size advisory remains.

Reference: [Microsoft SignalR JavaScript client](https://learn.microsoft.com/en-us/aspnet/core/signalr/javascript-client?view=aspnetcore-8.0), [authentication and authorization](https://learn.microsoft.com/en-us/aspnet/core/signalr/authn-and-authz?view=aspnetcore-8.0).

## Automatic shop greeting

Buyer-initiated starts now persist one shop greeting when the conversation has no messages. The text includes the supplier's public company name and is marked `IsAutomatic`, with an automatic-message badge in both chat views. Concurrent opens and retries share the existing transaction lock, preventing duplicate greetings. Previously empty conversations receive the greeting when started again; established histories remain unchanged. Received-RFQ seller starts do not generate an unsolicited greeting.

Automatic greetings do not create marketplace notices, count as buyer contact or grant the seller access before the buyer sends a real message. They are excluded from delivery/read acknowledgments. The composer remains empty, and the greeting appears even while the supplier is offline.

Migration `AddSupplierChatAutomaticMessages` adds the `IsAutomatic` bit column with default false. Verification: all 10 targeted supplier chat/realtime tests pass, frontend build passes, and browser checks confirm the shop bubble, badge, blank composer, reopening without duplicates, human replies and full-page history.
