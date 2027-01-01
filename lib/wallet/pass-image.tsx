import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import QRCode from "qrcode";

import { loadFont } from "@/lib/og";

import { artworkForRole, PASS_CREAM, passIdentity } from "./artwork";
import type { HackerDesign } from "./hacker-design";
import { profileQrValue } from "./pass";

export const PASS_IMAGE_SIZE = { width: 690, height: 1010 };

const artwork = new Map<string, string>();
async function pngDataUri(kit: string, file: string) {
  const key = kit + "/" + file;
  const cached = artwork.get(key);
  if (cached) return cached;
  const data = await readFile(
    join(process.cwd(), "lib", "wallet", "kit", kit, file),
  );
  const uri = `data:image/png;base64,${data.toString("base64")}`;
  artwork.set(key, uri);
  return uri;
}

export async function renderPassImage({
  role,
  name,
  userId,
  school,
  design,
}: {
  role: string;
  name: string;
  userId: string;
  school?: string;
  design?: HackerDesign;
}) {
  const art = artworkForRole(role, design);
  const identity = passIdentity(art.roleLabel, "", school);
  const longName = name.length > 18;
  const [background, wideLogo, qr, rubik] = await Promise.all([
    pngDataUri(art.kit, "normal/background.png"),
    pngDataUri(art.kit, "wideLogo.png"),
    QRCode.toDataURL(profileQrValue(userId), {
      width: 246,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#111111", light: "#ffffff" },
    }),
    loadFont("Rubik", 600),
  ]);
  const fonts = rubik
    ? [{ name: "Rubik", data: rubik, weight: 600 as const }]
    : [];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          backgroundColor: art.color,
          color: PASS_CREAM,
          fontFamily: "Rubik",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={background}
          width={690}
          height={1010}
          alt=""
          style={{ position: "absolute", inset: 0 }}
        />
        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            padding: "24px 36px 48px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={wideLogo} width={340} height={81} alt="" />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                paddingTop: 6,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 18,
                  fontWeight: 600,
                  letterSpacing: 2,
                }}
              >
                JANUARY
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 28,
                  fontWeight: 600,
                  marginTop: 6,
                }}
              >
                8–10
              </div>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flex: 1,
              alignItems: "flex-end",
              justifyContent: "center",
              paddingBottom: 28,
            }}
          >
            <div
              style={{
                display: "flex",
                backgroundColor: "#ffffff",
                borderRadius: 24,
                padding: 12,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} width={220} height={220} alt="" />
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: longName ? 34 : 44,
              fontWeight: 600,
              lineHeight: 1.05,
            }}
          >
            {name}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 12,
              fontSize: 18,
              fontWeight: 600,
              letterSpacing: 2,
              color: "rgba(255,248,231,0.85)",
            }}
          >
            {identity}
          </div>
        </div>
      </div>
    ),
    { ...PASS_IMAGE_SIZE, fonts },
  );
}

export async function renderPassPng(input: {
  role: string;
  name: string;
  userId: string;
  school?: string;
  design?: HackerDesign;
}) {
  const image = await renderPassImage(input);
  return Buffer.from(await image.arrayBuffer());
}
