import { QRCodeSVG } from "qrcode.react";

import {
  artworkForRole,
  PASS_CREAM,
  passIdentity,
} from "@/lib/wallet/artwork";
import type { WalletDesign } from "@/lib/wallet/pass";

export function PassCard({
  name,
  role,
  design,
  profileUrl,
  school,
  points,
}: {
  name: string;
  role: string;
  design?: WalletDesign;
  profileUrl: string;
  school?: string;
  points?: number;
}) {
  const art = artworkForRole(role, design);
  const identity = passIdentity(art.roleLabel, "", school);
  const longName = name.length > 18;

  return (
    <article
      className="relative mx-auto aspect-[690/1010] w-full max-w-[400px] overflow-hidden rounded-[20px] shadow-float"
      style={{ backgroundColor: art.color, color: PASS_CREAM }}
    >
      <picture className="absolute inset-0 size-full">
        <source
          srcSet={`/wallet/${art.slug}/background.webp`}
          type="image/webp"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/wallet/${art.slug}/background.png`}
          alt=""
          className="size-full object-cover"
        />
      </picture>
      <div className="relative flex h-full flex-col px-[5.2%] pt-[2.4%] pb-[5.4%]">
        <div className="flex items-start justify-between gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/wallet/${art.slug}/wideLogo.png`}
            alt="Hack Canada 2027"
            className="h-auto w-[54%] max-w-[240px] object-contain object-left"
          />
          <div className="pt-[1%] text-right leading-none">
            <p className="text-[clamp(0.62rem,2.4vw,0.78rem)] font-semibold tracking-[0.14em]">
              {points === undefined ? "JANUARY" : "POINTS"}
            </p>
            <p className="mt-1 text-[clamp(0.95rem,3.6vw,1.2rem)] font-semibold">
              {points ?? "8–10"}
            </p>
          </div>
        </div>
        <div className="flex flex-1 items-end justify-center pb-[5%]">
          <div className="rounded-[18px] bg-white p-3">
            <QRCodeSVG
              data-qr-code="true"
              value={profileUrl}
              size={132}
              level="M"
              marginSize={2}
              bgColor="#ffffff"
              fgColor="#111111"
            />
          </div>
        </div>
        <h2
          className={`leading-none font-semibold ${
            longName
              ? "text-[clamp(1.2rem,5vw,1.65rem)]"
              : "text-[clamp(1.55rem,6.4vw,2.15rem)]"
          }`}
        >
          {name}
        </h2>
        <p className="mt-2 text-[clamp(0.68rem,2.5vw,0.82rem)] font-semibold tracking-[0.12em] text-[#FFF8E7]/85">
          {identity}
        </p>
      </div>
    </article>
  );
}
