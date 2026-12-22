import Link from "next/link";
import { QrCodeIcon } from "@heroicons/react/24/outline";

import { Button } from "../ui/button";
import { DashCard } from "./DashCard";

interface DashboardQRCodeProps {
  isLocked: boolean;
  userId: string;
}

const DashboardQRCode = ({ isLocked }: DashboardQRCodeProps) => {
  return (
    <DashCard
      title="Your hacker pass"
      icon={<QrCodeIcon className="size-5" />}
      tone="coral"
      locked={isLocked && "Participants only"}
      description="Save this wallet pass to your phone, or download a copy. Show the QR at check-in, meals and workshops."
      action={
        <Button asChild disabled={isLocked}>
          <Link href="/qr-code">
            Show my pass
            <QrCodeIcon className="size-4" />
          </Link>
        </Button>
      }
    />
  );
};

export default DashboardQRCode;
