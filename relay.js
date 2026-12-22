// Client for Relay (https://github.com/praveen-p09/relay), which delivers reminders
// with retries, so a Telegram outage or a crash does not lose them.

const TIMEOUT_MS = 5000;

export const createRelay = ({ url, apiKey, fetch = globalThis.fetch }) => {
  const base = url.replace(/\/+$/, "");
  const headers = { Authorization: `Bearer ${apiKey}` };
  // Accepted by Relay, final result not known yet: notification id -> chat id.
  // Losing this on restart is fine: a blocked user is found at the next reminder.
  const pending = new Map();

  // Returns once Relay has stored the message. Throws if Relay did not accept it, so
  // the caller must not record it as sent. Safe to repeat with the same key.
  const send = async (key, chatId, text) => {
    const res = await fetch(`${base}/v1/notifications`, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        channel: "telegram",
        recipient: String(chatId),
        body: text,
        parse_mode: "MarkdownV2",
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      pending.set(data.id, chatId);
      return;
    }
    // Already accepted earlier with slightly different text, for example because the
    // user changed timezone in between. The first version counts.
    if (
      res.status === 422 &&
      String(data.detail).includes("Idempotency-Key was already used")
    ) {
      return;
    }
    throw new Error(`Relay returned ${res.status}`);
  };

  // Checks earlier messages and reports users who blocked the bot.
  const checkPending = async (onBlocked) => {
    for (const [id, chatId] of [...pending]) {
      const res = await fetch(`${base}/v1/notifications/${id}`, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 404) {
        pending.delete(id);
        continue;
      }
      if (!res.ok) throw new Error(`Relay returned ${res.status}`);
      const { status, error_code } = await res.json();
      if (status === "queued" || status === "sending") continue;
      if (status !== "sent") {
        console.error(`❌ Reminder ${id} to ${chatId} ${status}: ${error_code}`);
      }
      if (error_code === "recipient_blocked") await onBlocked(chatId);
      pending.delete(id);
    }
  };

  return { send, checkPending };
};
