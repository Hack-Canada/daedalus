import { ImageResponse } from "next/og";

import { isHackathonPhase, type HackathonPhase } from "@/config/phases";
import {
  eventDatesLabel,
  eventVenue,
  hackathonYear,
  siteConfig,
} from "@/config/site";
import { Cloud, loadFont, loadLogo, NAVY } from "@/lib/og";

export const ogSize = { width: 1200, height: 630 };
export const ogContentType = "image/png";

type Line = [string, string];
type CloudSpec = [number, number, number, number, string?];

type OgTheme = {
  sky: string;
  sea: string;
  line: string;
  brand: string | null;
  lines: Line[];
  shadow: string;
  date: string;
  cta: string | null;
  arrow: boolean;
  clouds: CloudSpec[];
};

const themes: Record<HackathonPhase, OgTheme> = {
  "pre-registration": {
    sky: "linear-gradient(180deg, #A9B4DC 0%, #D9CBE3 55%, #F8DDD3 100%)",
    sea: "linear-gradient(180deg, #8FA3CF 0%, #6479AE 100%)",
    line: "rgba(255,255,255,0.55)",
    brand: NAVY,
    lines: [
      ["Applications", NAVY],
      ["open soon", NAVY],
    ],
    shadow: "0 5px 0 rgba(4,50,81,0.35)",
    date: NAVY,
    cta: null,
    arrow: false,
    clouds: [
      [690, 400, 0.7, 0.8],
      [-50, 424, 0.7, 0.6],
    ],
  },
  "registration-open": {
    sky: "linear-gradient(180deg, #6FA6EA 0%, #9DC5F3 55%, #CFE3F9 100%)",
    sea: "linear-gradient(180deg, #4A8FDB 0%, #255FAE 100%)",
    line: "rgba(255,255,255,0.7)",
    brand: null,
    lines: [
      ["Hack Canada", "#FFFFFF"],
      ["2027", NAVY],
    ],
    shadow: "0 6px 0 rgba(4,50,81,0.35)",
    date: NAVY,
    cta: "Apply at",
    arrow: true,
    clouds: [
      [800, 384, 1, 0.9],
      [-40, 424, 0.7, 0.8],
    ],
  },
  "pre-event": {
    sky: "linear-gradient(180deg, #2E2A66 0%, #8A4A8C 55%, #F28C5E 100%)",
    sea: "linear-gradient(180deg, #4B3A7C 0%, #231F52 100%)",
    line: "rgba(255,190,140,0.8)",
    brand: "#FFD9B8",
    lines: [
      ["Applications", "#FFFFFF"],
      ["closed", "#FFC79A"],
    ],
    shadow: "0 6px 0 rgba(20,16,56,0.45)",
    date: "#FFFFFF",
    cta: "Check status at",
    arrow: false,
    clouds: [
      [1010, 404, 0.7, 0.55, "#5B3A7A"],
      [700, 420, 0.6, 0.45, "#5B3A7A"],
    ],
  },
  "during-event": {
    sky: "linear-gradient(180deg, #020B1F 0%, #043251 60%, #0B5480 100%)",
    sea: "linear-gradient(180deg, #06304D 0%, #021526 100%)",
    line: "rgba(255,216,77,0.55)",
    brand: "#FFFFFF",
    lines: [
      ["Happening", "#FFD84D"],
      ["now", "#FFD84D"],
    ],
    shadow: "0 6px 0 rgba(0,0,0,0.4)",
    date: "#FFFFFF",
    cta: null,
    arrow: false,
    clouds: [],
  },
  "post-event": {
    sky: "linear-gradient(180deg, #FFB52E 0%, #FFD271 55%, #FFF0C2 100%)",
    sea: "linear-gradient(180deg, #4A8FDB 0%, #255FAE 100%)",
    line: "rgba(255,255,255,0.85)",
    brand: NAVY,
    lines: [
      ["That's a", NAVY],
      ["wrap", NAVY],
    ],
    shadow: "0 6px 0 rgba(4,50,81,0.55)",
    date: NAVY,
    cta: null,
    arrow: false,
    clouds: [
      [-60, 420, 0.75, 0.95],
      [1040, 412, 0.7, 0.95],
    ],
  },
};

const stars: [number, number, number][] = [
  [96, 36, 3],
  [210, 24, 2],
  [348, 40, 3],
  [470, 22, 2],
  [590, 44, 3],
  [690, 96, 2],
  [770, 40, 3],
  [660, 170, 3],
  [800, 150, 2],
  [1164, 60, 3],
  [1150, 340, 2],
  [880, 370, 3],
  [620, 330, 2],
  [700, 400, 2],
];

function Scene({ phase }: { phase: HackathonPhase }) {
  if (phase === "pre-registration") {
    return (
      <svg
        width={1200}
        height={630}
        viewBox="0 0 1200 630"
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <circle cx={960} cy={488} r={150} fill="#FFF3E6" fillOpacity={0.45} />
        <circle cx={960} cy={488} r={96} fill="#FFF3E6" />
      </svg>
    );
  }

  if (phase === "pre-event") {
    return (
      <svg
        width={1200}
        height={630}
        viewBox="0 0 1200 630"
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <circle cx={960} cy={488} r={170} fill="#FFB35C" fillOpacity={0.25} />
        <circle cx={960} cy={488} r={120} fill="#FFB35C" />
      </svg>
    );
  }

  if (phase === "during-event") {
    return (
      <svg
        width={1200}
        height={630}
        viewBox="0 0 1200 630"
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        {stars.map(([cx, cy, r]) => (
          <circle
            key={`${cx}-${cy}`}
            cx={cx}
            cy={cy}
            r={r}
            fill="#FFFFFF"
            fillOpacity={0.9}
          />
        ))}
        <path d="M744 262L0 330L0 500Z" fill="#FFD84D" fillOpacity={0.16} />
        <path d="M744 262L1200 330L1200 480Z" fill="#FFD84D" fillOpacity={0.3} />
        <path
          d="M640 490Q680 446 744 446Q808 446 852 490Z"
          fill="#01101F"
        />
        <path d="M722 290L766 290L782 456L706 456Z" fill="#F4F8FC" />
        <path d="M718 332L770 332L774 372L714 372Z" fill="#D8402F" />
        <path d="M711 408L777 408L781 446L707 446Z" fill="#D8402F" />
        <rect x={712} y={280} width={64} height={12} fill={NAVY} />
        <rect x={726} y={244} width={36} height={36} fill="#FFD84D" />
        <path d="M718 244L744 218L770 244Z" fill="#D8402F" />
        <circle cx={744} cy={262} r={34} fill="#FFD84D" fillOpacity={0.35} />
      </svg>
    );
  }

  if (phase === "post-event") {
    const rays = [];
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1 + i / 8);
      const b = 0.055;
      const cx = 960;
      const cy = 488;
      const r = 1100;
      const q = (t: number) =>
        `${(cx + r * Math.cos(t)).toFixed(0)} ${(cy + r * Math.sin(t)).toFixed(0)}`;
      rays.push(
        <path
          key={i}
          d={`M${cx} ${cy}L${q(a - b)}L${q(a + b)}Z`}
          fill="#FFFFFF"
          fillOpacity={0.28}
        />,
      );
    }
    return (
      <svg
        width={1200}
        height={630}
        viewBox="0 0 1200 630"
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        {rays}
        <circle cx={960} cy={488} r={132} fill="#FF8A3D" />
      </svg>
    );
  }

  return null;
}

export function resolveOgPhase(
  requested: string | null | undefined,
  fallback: HackathonPhase,
): HackathonPhase {
  return requested && isHackathonPhase(requested) ? requested : fallback;
}

export async function renderPhaseOgImage(phase: HackathonPhase) {
  const theme = themes[phase];
  const [logoSrc, display, body] = await Promise.all([
    loadLogo(),
    loadFont("Londrina Solid", 900),
    loadFont("Inter", 700),
  ]);
  const fonts = [
    display && { name: "Londrina", data: display, weight: 900 as const },
    body && { name: "Inter", data: body, weight: 700 as const },
  ].filter((font) => !!font);

  const dateTop = theme.brand ? 408 : 360;
  const lineTop = theme.brand ? 112 : 56;

  return new ImageResponse(
    (
      <div
        style={{
          width: 1200,
          height: 630,
          display: "flex",
          position: "relative",
          overflow: "hidden",
          fontFamily: "Inter",
          background: theme.sky,
        }}
      >
        <Scene phase={phase} />
        {theme.clouds.map(([x, y, s, opacity, color]) => (
          <div
            key={`${x}-${y}`}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              display: "flex",
              opacity,
            }}
          >
            <Cloud x={x} y={y} s={s} color={color} />
          </div>
        ))}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 480,
            width: 1200,
            height: 150,
            borderTop: `8px solid ${theme.line}`,
            background: theme.sea,
          }}
        />
        {theme.brand ? (
          <div
            style={{
              position: "absolute",
              left: 64,
              top: 44,
              fontFamily: "Londrina",
              fontSize: 64,
              lineHeight: 1,
              color: theme.brand,
              whiteSpace: "nowrap",
            }}
          >
            {`Hack Canada ${hackathonYear}`}
          </div>
        ) : null}
        {theme.lines.map(([text, color], index) => (
          <div
            key={text}
            style={{
              position: "absolute",
              left: 64,
              top: lineTop + index * 136,
              fontFamily: "Londrina",
              fontSize: 152,
              lineHeight: 1,
              color,
              whiteSpace: "nowrap",
              ...(color === NAVY ? {} : { textShadow: theme.shadow }),
            }}
          >
            {text}
          </div>
        ))}
        <div
          style={{
            position: "absolute",
            left: 64,
            top: dateTop,
            fontSize: 36,
            lineHeight: 1.2,
            color: theme.date,
            whiteSpace: "nowrap",
          }}
        >
          {phase === "pre-registration"
            ? `${eventVenue}`
            : `${eventDatesLabel} · ${eventVenue}`}
        </div>
        {phase === "pre-registration" ? (
          <div
            style={{
              position: "absolute",
              left: 64,
              top: 540,
              fontFamily: "Londrina",
              fontSize: 56,
              lineHeight: 1,
              color: "#FFFFFF",
            }}
          >
            {eventDatesLabel}
          </div>
        ) : null}
        {theme.cta ? (
          <div
            style={{
              position: "absolute",
              left: 64,
              top: 504,
              fontSize: 28,
              lineHeight: 1.2,
              color: "#FFFFFF",
            }}
          >
            {theme.cta}
          </div>
        ) : null}
        {theme.cta ? (
          <div
            style={{
              position: "absolute",
              left: 64,
              top: 540,
              fontFamily: "Londrina",
              fontSize: 56,
              lineHeight: 1,
              color: "#FFFFFF",
            }}
          >
            {siteConfig.metadataBase.host}
          </div>
        ) : null}
        {theme.arrow ? (
          <div
            style={{
              position: "absolute",
              left: 1052,
              top: 513,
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
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoSrc}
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
    ),
    { ...ogSize, fonts },
  );
}
