"use client";

import { useState } from "react";
import { Download, Mail } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { clarityEvent } from "@/lib/clarity";

interface QRCodeActionsProps {
  userId: string;
  userEmail: string;
  fileName: string;
}

export function QRCodeActions({
  userId,
  userEmail,
  fileName,
}: QRCodeActionsProps) {
  const [isEmailSending, setIsEmailSending] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const response = await fetch("/api/qr-code/pass-image");
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || "Failed to download pass");
      }
      const blob = await response.blob();
      const pngUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = pngUrl;
      downloadLink.download = fileName;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      URL.revokeObjectURL(pngUrl);
      clarityEvent("pass_downloaded");
      toast.success("Pass downloaded");
    } catch (error) {
      console.error("Download error:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to download pass",
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSendEmail = async () => {
    setIsEmailSending(true);
    try {
      const response = await fetch("/api/qr-code/send-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ userId }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to send email");
      }

      clarityEvent("pass_emailed");
      toast.success(`Pass sent to ${userEmail}`);
    } catch (error) {
      console.error("Email error:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to send email",
      );
    } finally {
      setIsEmailSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button
        variant="outline"
        onClick={handleDownload}
        disabled={isDownloading}
        className="h-11 flex-1 gap-2 border-border bg-surface text-textPrimary hover:bg-backgroundMuted"
      >
        <Download className="h-4 w-4" />
        {isDownloading ? "Downloading..." : "Download pass"}
      </Button>

      <Button
        variant="outline"
        onClick={handleSendEmail}
        disabled={isEmailSending}
        className="h-11 flex-1 gap-2 border-border bg-surface text-textPrimary hover:bg-backgroundMuted"
      >
        <Mail className="h-4 w-4" />
        {isEmailSending ? "Sending..." : "Email me my pass"}
      </Button>
    </div>
  );
}
