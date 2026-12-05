// Real SMS gateway (TextBee). Completely separate from the voice/telephony stack.
// A judge's own Android phone runs the TextBee app and becomes the gateway: this
// module just POSTs to TextBee's cloud, which relays to that phone, which sends a
// real carrier SMS from its SIM. Gated behind TEXTBEE_API_KEY + TEXTBEE_DEVICE_ID:
// if either is unset we LOG instead of sending, so the feature degrades to
// "demo mode" with zero external dependency — exactly like VOICE_AGENT_URL.
import "server-only";

export interface SmsResult {
  status: "sent" | "skipped" | "failed";
  reason?: string;
}

const BASE = "https://api.textbee.dev/api/v1/gateway";

/**
 * Send a real SMS to a single recipient via the TextBee Android gateway.
 * `to` must be E.164 (+91XXXXXXXXXX). Never throws — returns a status the caller
 * can surface to the UI.
 */
export async function sendRealSms(to: string, message: string): Promise<SmsResult> {
  const apiKey = process.env.TEXTBEE_API_KEY;
  const deviceId = process.env.TEXTBEE_DEVICE_ID;
  if (!apiKey || !deviceId) {
    console.log("[textbee] gateway not configured — would SMS", to, `(${message.length} chars)`);
    return { status: "skipped", reason: "SMS gateway not configured" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`${BASE}/devices/${deviceId}/send-sms`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({ recipients: [to], message }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[textbee] send failed", res.status, detail.slice(0, 200));
      return { status: "failed", reason: `gateway ${res.status}` };
    }
    return { status: "sent" };
  } catch (e) {
    console.error("[textbee] send error", e);
    return { status: "failed", reason: "gateway unreachable" };
  } finally {
    clearTimeout(timeout);
  }
}
