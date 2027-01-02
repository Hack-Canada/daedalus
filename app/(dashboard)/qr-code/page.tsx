import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { checkInToken } from "@/lib/check-in-feed";
import { getPassSchool } from "@/lib/db/queries/application";
import { getUserPoints } from "@/lib/db/queries/points";
import { artworkForRole, passFileName } from "@/lib/wallet/artwork";
import { hackerDesignForEmail } from "@/lib/wallet/hacker-design";
import { walletDevice } from "@/lib/wallet/device";
import { BackButton } from "@/components/ui/back-button";
import PageWrapper from "@/components/PageWrapper";
import { CheckInConfirmation } from "@/components/qr-code/CheckInConfirmation";
import { PassPreview } from "@/components/qr-code/PassPreview";
import { QRCodeActions } from "@/components/qr-code/QRCodeActions";
import { WalletButtons } from "@/components/qr-code/WalletButtons";

export default async function QRCodePage() {
  const currentUser = await getCurrentUser();

  if (!currentUser?.id) {
    redirect("/sign-in");
  }

  if (currentUser.role === "unassigned") redirect("/");

  if (currentUser.status === "cancelled") {
    return (
      <PageWrapper>
        <div className="space-y-2">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            Your pass
          </h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-textSecondary">
            This pass is no longer active.
          </p>
        </div>
        <BackButton />
      </PageWrapper>
    );
  }

  const profileUrl = `https://app.hackcanada.org/profile/${currentUser.id}`;
  const design =
    currentUser.role === "hacker"
      ? await hackerDesignForEmail(currentUser.email)
      : undefined;
  const art = artworkForRole(currentUser.role, design);
  const name = currentUser.name || "Guest";
  const school = await getPassSchool(currentUser.id, currentUser.role);
  const points =
    currentUser.role === "hacker"
      ? await getUserPoints(currentUser.id)
      : undefined;
  const device = walletDevice((await headers()).get("user-agent") ?? "");

  return (
    <PageWrapper>
      <CheckInConfirmation token={checkInToken(currentUser.id)} name={name} />
      <div className="flex flex-col gap-6 md:gap-8">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl leading-[1.1] text-textPrimary md:text-4xl">
            Your pass
          </h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-textSecondary">
            {art.wallet
              ? device.phone
                ? "This is your wallet pass. Save it to your phone, or download a copy."
                : "This is your wallet pass. Save it on your phone, or download a copy here."
              : "Show this at check-in, meals and workshops. Download a copy if you want it offline."}
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[400px_minmax(0,1fr)]">
          <PassPreview
            name={name}
            role={currentUser.role}
            design={design}
            roleLabel={art.roleLabel}
            profileUrl={profileUrl}
            school={school}
            points={points}
          />

          <div className="space-y-5">
            {art.wallet && (
              <WalletButtons
                appleFirst={device.appleFirst}
                showShareQr={!device.phone}
              />
            )}
            <div>
              <h2 className="text-base font-bold text-textPrimary">
                Download a copy
              </h2>
              <p className="mt-1 text-sm text-textSecondary">
                {art.wallet
                  ? "Save the wallet pass image, or email it to yourself."
                  : "Download the pass or send it to your email so it works without Wi-Fi."}
              </p>
              <div className="mt-4">
                <QRCodeActions
                  userId={currentUser.id}
                  userEmail={currentUser.email || ""}
                  fileName={passFileName(art.roleLabel)}
                />
              </div>
            </div>
            <p className="text-sm text-textMuted">
              The pass QR is for check-in, meals and workshops. Other hackers can
              scan it to see your profile.
            </p>
            {currentUser.role === "hacker" && (
              <p className="text-sm text-textMuted">
                Scanning another hacker&apos;s profile grants 1 point. Adding
                this pass to your device gives 5.
              </p>
            )}
          </div>
        </div>
      </div>
      <BackButton />
    </PageWrapper>
  );
}
