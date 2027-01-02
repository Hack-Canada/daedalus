import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

import { isHackathonPhase, type HackathonPhase } from "@/config/phases";
import {
  eventDatesLabel,
  eventVenue,
  hackathonYear,
  siteConfig,
} from "@/config/site";
import {
  Cloud,
  loadFont,
  loadLogo,
  NAVY,
  SEA_GRADIENT,
  SKY_GRADIENT,
} from "@/lib/og";

export const ogSize = { width: 1200, height: 630 };
export const ogContentType = "image/png";

type IllustratedPhase = Exclude<HackathonPhase, "registration-open">;

// Each phase is a painted 1200x630 backdrop in public/og with type set on top.
// post-event has no headline here: it is carved into the sand in the artwork.
const scenes: Record<
  IllustratedPhase,
  { headline: string[]; ink: string; shadow?: string }
> = {
  "pre-registration": { headline: ["Applications", "open soon"], ink: NAVY },
  "pre-event": {
    headline: ["Applications", "closed"],
    ink: "#FFF4E6",
    shadow: "0 6px 0 rgba(38,16,66,0.55)",
  },
  "during-event": {
    headline: ["Happening", "now"],
    ink: "#FFE9A8",
    shadow: "0 6px 0 rgba(1,10,32,0.7)",
  },
  "post-event": { headline: [], ink: NAVY },
};

async function loadBackdrop(phase: IllustratedPhase) {
  const file = await readFile(
    path.join(process.cwd(), "public", "og", `${phase}.jpg`),
  );
  return `data:image/jpeg;base64,${file.toString("base64")}`;
}

function IllustratedCard({
  phase,
  backdrop,
  logo,
}: {
  phase: IllustratedPhase;
  backdrop: string;
  logo: string;
}) {
  const { headline, ink, shadow } = scenes[phase];
  const shade = shadow ? { textShadow: shadow } : {};

  return (
    <div
      style={{
        width: 1200,
        height: 630,
        display: "flex",
        position: "relative",
        fontFamily: "Inter",
        color: ink,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={backdrop}
        width={1200}
        height={630}
        alt=""
        style={{ position: "absolute", left: 0, top: 0 }}
      />
      <div
        style={{
          position: "absolute",
          left: 56,
          top: 22,
          display: "flex",
          flexDirection: "column",
          fontFamily: "Londrina",
          fontSize: 172,
          lineHeight: 0.98,
          whiteSpace: "nowrap",
          ...shade,
        }}
      >
        {headline.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 56,
          bottom: 28,
          display: "flex",
          alignItems: "center",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo}
          width={100}
          height={100}
          alt=""
          style={{ borderRadius: 9999, border: "4px solid #FFFFFF" }}
        />
        <div
          style={{ display: "flex", flexDirection: "column", marginLeft: 20 }}
        >
          <div style={{ fontFamily: "Londrina", fontSize: 58, lineHeight: 1 }}>
            {`Hack Canada ${hackathonYear}`}
          </div>
          <div style={{ fontSize: 24, lineHeight: 1.35 }}>
            {`${eventDatesLabel}, ${eventVenue}`}
          </div>
        </div>
      </div>
    </div>
  );
}

function ApplyCard({ logo }: { logo: string }) {
  const headline = {
    position: "absolute",
    left: 64,
    fontFamily: "Londrina",
    fontSize: 152,
    lineHeight: 1,
    whiteSpace: "nowrap",
  } as const;

  return (
    <div
      style={{
        width: 1200,
        height: 630,
        display: "flex",
        position: "relative",
        overflow: "hidden",
        fontFamily: "Inter",
        background: SKY_GRADIENT,
      }}
    >
      <Cloud x={840} y={380} s={1} color="#FFFFFF" opacity={1} />
      <Cloud x={-40} y={424} s={0.7} color="#F3F8FE" opacity={1} />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 480,
          width: 1200,
          height: 150,
          borderTop: "8px solid #EAF3FD",
          background: SEA_GRADIENT,
        }}
      />
      <div
        style={{
          ...headline,
          top: 56,
          color: "#FFFFFF",
          textShadow: "0 6px 0 rgba(4,50,81,0.35)",
        }}
      >
        Hack Canada
      </div>
      <div style={{ ...headline, top: 192, color: NAVY }}>{`${hackathonYear}`}</div>
      <div
        style={{
          position: "absolute",
          left: 64,
          top: 364,
          fontSize: 36,
          lineHeight: 1.2,
          color: NAVY,
          whiteSpace: "nowrap",
        }}
      >
        {`${eventDatesLabel} · ${eventVenue}`}
      </div>
      <div
        style={{
          position: "absolute",
          left: 64,
          top: 500,
          fontSize: 30,
          lineHeight: 1.2,
          color: "#FFFFFF",
        }}
      >
        Apply at
      </div>
      <div
        style={{
          position: "absolute",
          left: 64,
          top: 538,
          fontFamily: "Londrina",
          fontSize: 64,
          lineHeight: 1,
          color: "#FFFFFF",
        }}
      >
        {siteConfig.metadataBase.host}
      </div>
      <div
        style={{
          position: "absolute",
          left: 1052,
          top: 517,
          width: 84,
          height: 84,
          borderRadius: 9999,
          background: NAVY,
          border: "4px solid #FFFFFF",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          width={38}
          height={38}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logo}
        width={288}
        height={288}
        alt=""
        style={{
          position: "absolute",
          left: 848,
          top: 44,
          borderRadius: 9999,
          border: "10px solid #FFFFFF",
          transform: "rotate(-8deg)",
        }}
      />
    </div>
  );
}

export function resolveOgPhase(
  requested: string | null | undefined,
  fallback: HackathonPhase,
): HackathonPhase {
  return requested && isHackathonPhase(requested) ? requested : fallback;
}

export async function renderPhaseOgImage(phase: HackathonPhase) {
  const [logo, display, body] = await Promise.all([
    loadLogo(),
    loadFont("Londrina Solid", 900),
    loadFont("Inter", 700),
  ]);
  const fonts = [
    display && { name: "Londrina", data: display, weight: 900 as const },
    body && { name: "Inter", data: body, weight: 700 as const },
  ].filter((font) => !!font);

  return new ImageResponse(
    phase === "registration-open" ? (
      <ApplyCard logo={logo} />
    ) : (
      <IllustratedCard
        phase={phase}
        backdrop={await loadBackdrop(phase)}
        logo={logo}
      />
    ),
    { ...ogSize, fonts },
  );
}
