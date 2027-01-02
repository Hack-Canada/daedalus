import { Img, Text } from "@react-email/components";

import { EmailShell, paragraph } from "./EmailShell";

type Props = {
  name: string;
  roleLabel: string;
  passSrc: string;
  passHref: string;
};

const QRCodeEmail = ({ name, roleLabel, passSrc, passHref }: Props) => {
  return (
    <EmailShell
      preview={`Your Hack Canada 2027 ${roleLabel}`}
      title="Your pass is ready"
      action={{ href: passHref, label: "Open your pass" }}
      footnote="This QR code is yours, so please don't forward this email."
    >
      <Text style={paragraph}>
        Hi {name}, here&apos;s your pass for Hack Canada, January 8–10 at Myhal
        Centre. Show the QR code at check-in, meals and workshops.
      </Text>
      <Img
        src={passSrc}
        width={320}
        height={468}
        alt={`${roleLabel} for ${name}, with check-in QR code`}
        style={{
          display: "block",
          margin: "8px auto 24px",
          width: "320px",
          height: "auto",
          borderRadius: "16px",
        }}
      />
    </EmailShell>
  );
};

export default QRCodeEmail;
