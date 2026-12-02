import { CodeBlock, EmailShell, paragraph } from "./EmailShell";

interface WelcomeEmailProps {
  name: string;
  verificationCode: string;
  verificationUrl: string;
}

const WelcomeEmail = ({
  name,
  verificationCode,
  verificationUrl,
}: WelcomeEmailProps) => (
  <EmailShell
    preview={`Hack Canada sign-in code ${verificationCode}`}
    title="Your sign-in code"
    action={{ href: verificationUrl, label: "Open Hack Canada" }}
    footnote="If you did not create an account, delete this message."
  >
    <p style={paragraph}>Hi {name},</p>
    <p style={paragraph}>
      Enter this code on the Hack Canada site. It expires in 60 minutes.
    </p>
    <CodeBlock code={verificationCode} />
  </EmailShell>
);

export default WelcomeEmail;
