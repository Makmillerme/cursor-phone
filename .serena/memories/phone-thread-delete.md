# Deleted threads reappearing (2026-12-07)

The phone list is every grok session under /root, not only chats created with the New thread button. Unknown rows were older terminal chats plus probe sessions titled "Reply with the single word pong" from the invalid-request checks. Sending into the chat held by the TUI forks a new session, so another unknown row appears.

deleteThread already tombstones the id in /root/.cursor-phone/deleted-threads.json and listThreads skips it. The list still came back because the sheet refetched a cached GET /api/threads, and an in-flight load could replace the list after a successful delete. GET now sends Cache-Control: no-store, the sheet and the chat poller use cache: no-store, and a newer delete invalidates an older load. rememberThread ignores a tombstoned id. prompt_history.jsonl is left intact because the TUI appends to it. Page pid 6594.
