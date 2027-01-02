"use client";

import { useEffect, useRef, useState } from "react";
import { Wallet } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import { clarityEvent } from "@/lib/clarity";

export function WalletButtons({
  appleFirst,
  showShareQr,
}: {
  appleFirst: boolean;
  showShareQr: boolean;
}) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [retryIn, setRetryIn] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const trackedWallet = useRef(false);
  const started = useRef(false);
  const walletName = appleFirst ? "Apple Wallet" : "Google Wallet";

  const markWalletCreated = (url: string) => {
    setShareUrl(url);
    if (!trackedWallet.current) {
      trackedWallet.current = true;
      clarityEvent("wallet_pass_created");
    }
    return url;
  };

  const issue = async () => {
    setPending(true);
    setError(null);
    try {
      for (let attempt = 0; ; attempt++) {
        const response = await fetch("/api/wallet/pass", { method: "POST" });
        const result = response.headers.get("content-type")?.includes("application/json")
          ? await response.json()
          : null;
        if (response.status === 409 && attempt < 3) {
          for (let seconds = 3; seconds > 0; seconds--) {
            setRetryIn(seconds);
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
          setRetryIn(0);
          continue;
        }
        if (!response.ok || !result?.success || !result.data?.shareUrl) {
          throw new Error(result?.message || "Could not create a wallet pass. Please try again.");
        }
        return markWalletCreated(result.data.shareUrl);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Couldn't prepare your wallet pass";
      setError(message);
      throw err;
    } finally {
      setPending(false);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void issue().catch(() => undefined);
    // Issue once so desktop can show the share QR without a second click.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openShare = async () => {
    try {
      const url = shareUrl ?? (await issue());
      if (!url) return;
      if (showShareQr) {
        window.open(url, "_blank", "noopener,noreferrer");
      } else {
        window.location.assign(url);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't prepare your wallet pass",
      );
    }
  };

  return (
    <div className="rounded-[20px] border border-[#e5eaf0] bg-white p-4 text-[#0f2233] sm:p-6">
      <h2 className="text-base font-bold">Save wallet pass</h2>
      <p className="mt-1 text-sm text-[#3b4a5a]">
        {showShareQr
          ? "Scan with your phone to add this wallet pass to Apple Wallet or Google Wallet."
          : `Add this wallet pass to ${walletName}. It stays on your phone for check-in.`}
      </p>
      {showShareQr ? (
        <div className="mt-4">
          {shareUrl ? (
            <div className="flex items-center gap-3">
              <div className="rounded-xl border border-[#e5eaf0] bg-white p-2">
                <QRCodeSVG value={shareUrl} size={112} level="M" marginSize={1} />
              </div>
              <p className="max-w-[14rem] text-sm text-[#3b4a5a]">
                This QR opens the wallet pass on your phone.
                <span className="mt-1 block text-xs">Not for check-in.</span>
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void openShare()}
          disabled={pending && !shareUrl}
          aria-label={`Add to ${walletName}`}
          className={
            appleFirst
              ? "mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-black px-4 text-[17px] font-semibold text-white focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-wait disabled:opacity-60"
              : "mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1f1f1f] px-4 text-[15px] font-medium tracking-[0.01em] text-white focus-visible:ring-2 focus-visible:ring-[#1f1f1f] focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-wait disabled:opacity-60"
          }
          style={{
            fontFamily: appleFirst
              ? '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif'
              : 'Roboto, "Noto Sans", sans-serif',
          }}
        >
          <Wallet className="size-5" aria-hidden="true" />
          Add to Wallet
        </button>
      )}
      {pending && !shareUrl && (
        <p role="status" className="mt-3 text-sm text-[#3b4a5a]">
          {retryIn
            ? `Your pass is still being prepared. Checking again in ${retryIn}s…`
            : "Preparing your pass…"}
        </p>
      )}
      {error && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-[#9b2c2c]">{error}</p>
          <button
            type="button"
            onClick={() => void issue().catch(() => undefined)}
            className="text-sm font-semibold text-[#1a6dbd] underline-offset-2 hover:underline"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
