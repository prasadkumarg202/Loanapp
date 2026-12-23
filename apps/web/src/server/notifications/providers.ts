import "server-only";
import { env } from "../env";

export interface SendRequest {
  to: string;
  subject?: string;
  body: string;
}
export interface SendResult {
  providerMessageId: string | null;
}
export class ProviderNotConfigured extends Error {}

export interface ChannelProvider {
  name: string;
  send(req: SendRequest): Promise<SendResult>;
}

/** Development provider: records the event, contacts nobody. */
export const mockProvider: ChannelProvider = {
  name: "mock",
  async send() {
    return { providerMessageId: `mock_${Date.now().toString(36)}` };
  },
};

const twilioSms: ChannelProvider = {
  name: "twilio",
  async send({ to, body }) {
    const e = env();
    if (!e.TWILIO_ACCOUNT_SID || !e.TWILIO_AUTH_TOKEN || !e.TWILIO_FROM) throw new ProviderNotConfigured("Twilio not configured");
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${e.TWILIO_ACCOUNT_SID}:${e.TWILIO_AUTH_TOKEN}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: e.TWILIO_FROM, Body: body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
    const json = (await res.json()) as { sid?: string };
    return { providerMessageId: json.sid ?? null };
  },
};

const resendEmail: ChannelProvider = {
  name: "resend",
  async send({ to, subject, body }) {
    const e = env();
    if (!e.RESEND_API_KEY || !e.EMAIL_FROM) throw new ProviderNotConfigured("Resend not configured");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: e.EMAIL_FROM, to, subject, text: body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Resend responded ${res.status}`);
    const json = (await res.json()) as { id?: string };
    return { providerMessageId: json.id ?? null };
  },
};

/** WhatsApp Business needs approved templates and opt-in; not wired yet. */
const whatsappUnconfigured: ChannelProvider = {
  name: "whatsapp-unconfigured",
  async send() {
    throw new ProviderNotConfigured("WhatsApp Business API is not configured");
  },
};

export function providerFor(channel: "sms" | "email" | "whatsapp"): ChannelProvider {
  const e = env();
  if (e.NOTIFICATIONS_MODE === "mock") return mockProvider;
  if (channel === "sms") return e.SMS_PROVIDER === "twilio" ? twilioSms : whatsappUnconfigured;
  if (channel === "email") return e.EMAIL_PROVIDER === "resend" ? resendEmail : whatsappUnconfigured;
  return whatsappUnconfigured;
}
