import { optionalServiceEnabled } from "@/lib/ops/runtime";
import {
  SendEmailCommand,
  SendRawEmailCommand,
  SESClient,
} from "@aws-sdk/client-ses";
import { render, toPlainText } from "@react-email/render";
import { and, desc, eq } from "drizzle-orm";
import type { ReactElement } from "react";

import { hackathonYear } from "@/config/site";
import ApplicationReminderEmail from "@/components/emails/ApplicationReminderEmail";
import ApplicationSubmittedEmail from "@/components/emails/ApplicationSubmittedEmail";
import { APP_URL } from "@/components/emails/EmailShell";
import ResetPasswordEmail from "@/components/emails/ResetPasswordEmail";
import {
  RsvpCancelEmail,
  RsvpConfirmEmail,
} from "@/components/emails/RsvpEmails";
import TeamAcceptedEmail from "@/components/emails/TeamAcceptedEmail";
import TeamRequestEmail from "@/components/emails/TeamRequestEmail";
import WelcomeEmail from "@/components/emails/WelcomeEmail";
import { db } from "@/lib/db";
import { emailTemplateRevisions } from "@/lib/db/schema";

const ses = new SESClient({
  maxAttempts: 2,
  requestHandler: { connectionTimeout: 2000, requestTimeout: 7000, throwOnRequestTimeout: true },
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
  },
});

const REPLY_TO = "hi@hackcanada.org";

type SendEmailResult = {
  success: boolean;
  error?: string;
  messageId?: string;
};

type InlineImage = {
  cid: string;
  base64Data: string;
  mimeType: string;
};

export const sendEmailWithInlineImages = async (
  to: string,
  subject: string,
  htmlBody: string,
  inlineImages: InlineImage[],
): Promise<SendEmailResult> => {
  const boundary = `----=_Part_${Date.now()}_${Math.random().toString(36).substring(2)}`;
  const fromAddress = `Hack Canada <${process.env.AWS_SES_NO_REPLY_EMAIL!}>`;

  let rawEmail = [
    `From: ${fromAddress}`,
    `Reply-To: ${REPLY_TO}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/related; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset=UTF-8`,
    `Content-Transfer-Encoding: 7bit`,
    ``,
    htmlBody,
  ].join("\r\n");

  for (const image of inlineImages) {
    rawEmail += [
      ``,
      `--${boundary}`,
      `Content-Type: ${image.mimeType}`,
      `Content-Transfer-Encoding: base64`,
      `Content-ID: <${image.cid}>`,
      `Content-Disposition: inline; filename="${image.cid}.png"`,
      ``,
      image.base64Data.replace(/(.{76})/g, "$1\r\n"),
    ].join("\r\n");
  }

  rawEmail += `\r\n--${boundary}--`;

  const command = new SendRawEmailCommand({
    RawMessage: {
      Data: Buffer.from(rawEmail),
    },
  });

  try {
    await ses.send(command, { abortSignal: AbortSignal.timeout(12000) });
    return { success: true };
  } catch (error) {
    console.error("Error sending raw email with SES:", error);
    return {
      success: false,
      error: "Something went wrong. Email could not be sent.",
    };
  }
};

export const sendEmail = async (
  to: string,
  subject: string,
  body: string,
  from?: string,
): Promise<SendEmailResult> => {
  const command = new SendEmailCommand({
    Source: `Hack Canada <${process.env.AWS_SES_NO_REPLY_EMAIL!}>` || "",
    Destination: {
      ToAddresses: [to],
    },
    ReplyToAddresses: [REPLY_TO],
    Message: {
      Body: {
        Html: {
          Charset: "UTF-8",
          Data: body,
        },
        Text: {
          Charset: "UTF-8",
          Data: toPlainText(body),
        },
      },
      Subject: {
        Charset: "UTF-8",
        Data: subject,
      },
    },
  });

  try {
    const response = await ses.send(command, { abortSignal: AbortSignal.timeout(12000) });
    console.log("Email sent", { to, messageId: response.MessageId });
    return { success: true, messageId: response.MessageId };
  } catch (error) {
    console.error("Error sending email with SES:", error);
    return {
      success: false,
      error: "Something went wrong. Email could not be sent.",
    };
  }
};

type WelcomeEmailProps = {
  name: string;
  email: string;
  verificationCode: string;
  token: string;
};

export const sendWelcomeEmail = async (data: WelcomeEmailProps) => {
  const { name, email, verificationCode, token } = data;

  const verificationUrl = `${APP_URL}/email-verification?${new URLSearchParams({ token, code: verificationCode, email })}`;

  const body = await render(
    WelcomeEmail({
      name,
      verificationCode,
      verificationUrl,
    }),
  );

  const result = await sendEmail(
    email,
    `${verificationCode} is your Hack Canada code`,
    body,
    process.env.AWS_SES_NO_REPLY_EMAIL,
  );
  return result;
};

type ResetPasswordEmailProps = {
  name: string;
  email: string;
  subject: string;
  token: string;
};

export const sendResetPasswordEmail = async (data: ResetPasswordEmailProps) => {
  const { name, email, subject, token } = data;

  const resetUrl = `${APP_URL}/reset-password/${token}`;

  const body = await render(
    ResetPasswordEmail({
      name,
      resetUrl,
    }),
  );

  const result = await sendEmail(
    email,
    subject,
    body,
    process.env.AWS_SES_NO_REPLY_EMAIL,
  );

  return result;
};

type ApplicationSubmittedEmailProps = {
  name: string;
  email: string;
  subject: string;
};

export const sendApplicationSubmittedEmail = async (
  data: ApplicationSubmittedEmailProps,
) => {
  const { name, email, subject } = data;

  const body = await render(
    ApplicationSubmittedEmail({
      name,
    }),
  );

  const result = await sendEmail(
    email,
    subject,
    body,
    process.env.AWS_SES_NO_REPLY_EMAIL,
  );

  return result;
};

const teamPageUrl = () => `${APP_URL}/apply/teams`;

export const sendTeamRequestEmail = async (data: {
  to: string;
  ownerName: string;
  requesterName: string;
  teamName: string;
}) => {
  const body = await render(
    TeamRequestEmail({
      ownerName: data.ownerName,
      requesterName: data.requesterName,
      teamName: data.teamName,
      reviewUrl: teamPageUrl(),
    }),
  );
  return sendEmail(
    data.to,
    `${data.requesterName} asked to join ${data.teamName}`,
    body,
  );
};

export const sendTeamAcceptedEmail = async (data: {
  to: string;
  name: string;
  teamName: string;
}) => {
  const body = await render(
    TeamAcceptedEmail({
      name: data.name,
      teamName: data.teamName,
      teamUrl: teamPageUrl(),
    }),
  );
  return sendEmail(data.to, `You're on ${data.teamName}`, body);
};

function applyEmailTokens(value: string, name: string, userId: string) {
  const first = name.trim().split(/\s+/)[0] || name;
  return value
    .replaceAll("%7BfirstName%7D", encodeURIComponent(first))
    .replaceAll("%7Bname%7D", encodeURIComponent(name))
    .replaceAll("%7BuserId%7D", encodeURIComponent(userId))
    .replaceAll("{firstName}", first)
    .replaceAll("{name}", name)
    .replaceAll("{userId}", userId);
}

function assertEmailTokens() {
  const filled = applyEmailTokens(
    "Hi {name} ({firstName}) id={userId} url=%7BuserId%7D",
    "Ada Lovelace",
    "u 1",
  );
  if (filled !== "Hi Ada Lovelace (Ada) id=u 1 url=u%201") {
    throw new Error(`email tokens: ${filled}`);
  }
}

assertEmailTokens();

// ponytail: one query per send. A just-approved admin template is picked up on the next RSVP.
async function liveTemplate(templateId: string) {
  try {
    const [row] = await db
      .select({
        subject: emailTemplateRevisions.subject,
        html: emailTemplateRevisions.html,
      })
      .from(emailTemplateRevisions)
      .where(
        and(
          eq(emailTemplateRevisions.templateId, templateId),
          eq(emailTemplateRevisions.status, "live"),
        ),
      )
      .orderBy(desc(emailTemplateRevisions.createdAt))
      .limit(1);
    return row ?? null;
  } catch (error) {
    console.error(`Live ${templateId} template lookup failed`, error);
    return null;
  }
}

async function sendManagedTemplate(input: {
  templateId: "rsvp-confirm" | "rsvp-cancel";
  subject: string;
  email: string;
  name: string;
  userId: string;
  fallback: ReactElement;
}) {
  const live = await liveTemplate(input.templateId);
  const subject = live
    ? applyEmailTokens(live.subject, input.name, input.userId)
    : input.subject;
  const html = live
    ? applyEmailTokens(live.html, input.name, input.userId)
    : await render(input.fallback);
  return sendEmail(input.email, subject, html);
}

export const sendRsvpConfirmEmail = (data: {
  name: string;
  email: string;
  userId: string;
}) =>
  sendManagedTemplate({
    templateId: "rsvp-confirm",
    subject: "You're confirmed for Hack Canada",
    fallback: RsvpConfirmEmail({ name: data.name }),
    ...data,
  });

export const sendRsvpCancelEmail = (data: {
  name: string;
  email: string;
  userId: string;
}) =>
  sendManagedTemplate({
    templateId: "rsvp-cancel",
    subject: "Your Hack Canada RSVP is cancelled",
    fallback: RsvpCancelEmail({ name: data.name }),
    ...data,
  });

type ApplicationReminderEmailProps = {
  name: string;
  email: string;
  hasDraft: boolean;
};

export const sendApplicationReminderEmail = async (
  data: ApplicationReminderEmailProps,
) => {
  if (!(await optionalServiceEnabled("optionalEmail"))) return { success: false, error: "Application reminders are paused by operations." };
  const { name, email, hasDraft } = data;

  const subject = hasDraft
    ? "Quick reminder about your Hack Canada application"
    : "Your Hack Canada application";

  const htmlBody = await render(ApplicationReminderEmail({ name, hasDraft }));

  const textBody = hasDraft
    ? `Hi ${name},\n\nYou started your Hack Canada ${hackathonYear} application but haven't submitted it yet. Your progress is saved, so you can pick up right where you left off.\n\nIt only takes a few more minutes to finish.\n\nFinish your application: ${APP_URL}/apply\n\nSee you soon,\nThe Hack Canada team\n\nThis address doesn't receive replies. Write to hi@hackcanada.org if you need us.`
    : `Hi ${name},\n\nYou made a Hack Canada account a little while ago, but we haven't seen an application from you yet.\n\nIf you're still keen on Hack Canada ${hackathonYear}, applying only takes a few minutes. Come solo or bring your crew. We'd love to have you.\n\nStart your application: ${APP_URL}/apply\n\nSee you soon,\nThe Hack Canada team\n\nThis address doesn't receive replies. Write to hi@hackcanada.org if you need us.`;

  const command = new SendEmailCommand({
    Source: `Hack Canada <${process.env.AWS_SES_NO_REPLY_EMAIL!}>` || "",
    Destination: {
      ToAddresses: [email],
    },
    ReplyToAddresses: [REPLY_TO],
    Message: {
      Body: {
        Html: {
          Charset: "UTF-8",
          Data: htmlBody,
        },
        Text: {
          Charset: "UTF-8",
          Data: textBody,
        },
      },
      Subject: {
        Charset: "UTF-8",
        Data: subject,
      },
    },
  });

  try {
    await ses.send(command, { abortSignal: AbortSignal.timeout(12000) });
    return { success: true };
  } catch (error) {
    console.error("Error sending email with SES:", error);
    return {
      success: false,
      error: "Something went wrong. Email could not be sent.",
    };
  }
};
