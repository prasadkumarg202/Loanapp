import { brand } from "@/lib/brand";

export type Channel = "sms" | "email" | "whatsapp";

export interface Rendered {
  sms: string;
  emailSubject: string;
  emailText: string;
  /** Stored in notification_logs. Must never contain codes, amounts or ID numbers. */
  preview: string;
}

export interface Template<V> {
  key: string;
  version: number;
  /** transactional = always allowed on enabled channels; reminder = needs explicit opt-in. */
  kind: "security" | "transactional" | "reminder";
  channels: Channel[];
  render(vars: V): Rendered;
}

const sign = `— ${brand.name}`;
const accountLink = `${brand.siteUrl}/account`;

export const templates = {
  otp: {
    key: "otp",
    version: 1,
    kind: "security",
    channels: ["sms"],
    render: ({ code }: { code: string }) => ({
      sms: `${code} is your ${brand.name} login code. It expires in 10 minutes. Never share it with anyone, including our staff.`,
      emailSubject: "",
      emailText: "",
      preview: "Login code sent",
    }),
  },
  application_received: {
    key: "application_received",
    version: 1,
    kind: "transactional",
    channels: ["sms", "email"],
    render: ({ ref }: { ref: string }) => ({
      sms: `We've received your home loan application ${ref}. Track it at ${accountLink} ${sign}`,
      emailSubject: `Application ${ref} received`,
      emailText: `Thank you. Your application ${ref} has been received.\n\nYou can see its progress and any pending tasks at ${accountLink}.\n\nThis confirms receipt only. It is not an approval or an offer of credit.\n\n${sign}`,
      preview: `Application ${ref} received`,
    }),
  },
  draft_reminder: {
    key: "draft_reminder",
    version: 1,
    kind: "reminder",
    channels: ["sms", "email"],
    render: ({ ref }: { ref: string }) => ({
      sms: `Your saved application ${ref} is waiting for you. Continue at ${accountLink}. Reply STOP or turn reminders off in settings. ${sign}`,
      emailSubject: "Your saved application",
      emailText: `Your application ${ref} is saved as a draft. Continue whenever you're ready: ${accountLink}\n\nYou're receiving this because you turned on draft reminders. Turn them off in Settings at any time.\n\n${sign}`,
      preview: `Draft reminder for ${ref}`,
    }),
  },
  documents_requested: {
    key: "documents_requested",
    version: 1,
    kind: "transactional",
    channels: ["sms", "email"],
    render: ({ ref }: { ref: string }) => ({
      sms: `A document is needed for application ${ref}. Sign in to see what's needed: ${accountLink} ${sign}`,
      emailSubject: `Action needed on ${ref}`,
      emailText: `Something more is needed for application ${ref}. Sign in to see the details — we don't include them in email for your privacy.\n\n${accountLink}\n\n${sign}`,
      preview: `Document request for ${ref}`,
    }),
  },
  status_update: {
    key: "status_update",
    version: 1,
    kind: "transactional",
    channels: ["sms", "email"],
    render: ({ ref }: { ref: string }) => ({
      sms: `There's an update on application ${ref}. Sign in to view it: ${accountLink} ${sign}`,
      emailSubject: `Update on ${ref}`,
      emailText: `There's a new update on application ${ref}. For your privacy, sign in to see it:\n\n${accountLink}\n\n${sign}`,
      preview: `Status update for ${ref}`,
    }),
  },
  partner_contact: {
    key: "partner_contact",
    version: 1,
    kind: "transactional",
    channels: ["sms", "email"],
    render: ({ ref, partner }: { ref: string; partner: string }) => ({
      sms: `${partner} may contact you about application ${ref}. We never ask for OTPs or passwords by phone. ${sign}`,
      emailSubject: `${partner} may contact you`,
      emailText: `${partner}, the lender your application ${ref} was sent to, may contact you directly.\n\nNeither we nor the lender will ever ask for your OTP, passwords or card PIN.\n\n${sign}`,
      preview: `Partner contact notice for ${ref}`,
    }),
  },
  ticket_update: {
    key: "ticket_update",
    version: 1,
    kind: "transactional",
    channels: ["sms", "email"],
    render: ({ ticket }: { ticket: string }) => ({
      sms: `Your support request ${ticket} has a reply. View it at ${accountLink}/support ${sign}`,
      emailSubject: `Reply on ${ticket}`,
      emailText: `There's a reply on your support request ${ticket}: ${accountLink}/support\n\n${sign}`,
      preview: `Ticket ${ticket} update`,
    }),
  },
} satisfies Record<string, Template<never>>;

export type TemplateKey = keyof typeof templates;
export type TemplateVars<K extends TemplateKey> = Parameters<(typeof templates)[K]["render"]>[0];
