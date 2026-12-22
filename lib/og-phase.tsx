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
type CloudSpec = [number, number, number, string];

type OgTheme = {
  sky: string;
  sea: string;
  line: string;
  brand: string | null;
  lines: Line[];
  shadow: string;
  headlineSize: number;
  headlineTop: number;
  headlineStep: number;
  clouds: CloudSpec[];
};

const themes: Record<HackathonPhase, OgTheme> = {
  "pre-registration": {
    sky: "linear-gradient(180deg, #A9B4DC 0%, #D9CBE3 55%, #F8DDD3 100%)",
    sea: "linear-gradient(180deg, #5F76AE 0%, #435790 100%)",
    line: "#E9E3EE",
    brand: NAVY,
    lines: [
      ["Applications", NAVY],
      ["open soon", NAVY],
    ],
    shadow: "0 5px 0 rgba(4,50,81,0.35)",
    headlineSize: 164,
    headlineTop: 108,
    headlineStep: 146,
    clouds: [
      [1060, 414, 0.7, "#FFFFFF"],
      [-50, 424, 0.7, "#F6EEF3"],
    ],
  },
  "registration-open": {
    sky: "linear-gradient(180deg, #6FA6EA 0%, #9DC5F3 55%, #CFE3F9 100%)",
    sea: "linear-gradient(180deg, #4A8FDB 0%, #255FAE 100%)",
    line: "#EAF3FD",
    brand: null,
    lines: [
      ["Hack Canada", "#FFFFFF"],
      ["2027", NAVY],
    ],
    shadow: "0 6px 0 rgba(4,50,81,0.35)",
    headlineSize: 152,
    headlineTop: 56,
    headlineStep: 136,
    clouds: [
      [840, 380, 1, "#FFFFFF"],
      [-40, 424, 0.7, "#F3F8FE"],
    ],
  },
  "pre-event": {
    sky: "linear-gradient(180deg, #2E2A66 0%, #8A4A8C 55%, #F28C5E 100%)",
    sea: "linear-gradient(180deg, #4B3A7C 0%, #231F52 100%)",
    line: "#FFBE8C",
    brand: "#FFD9B8",
    lines: [
      ["Applications", "#FFFFFF"],
      ["closed", "#FFC79A"],
    ],
    shadow: "0 6px 0 rgba(20,16,56,0.45)",
    headlineSize: 164,
    headlineTop: 108,
    headlineStep: 146,
    clouds: [
      [1050, 404, 0.75, "#5B3A7A"],
      [700, 424, 0.6, "#744680"],
    ],
  },
  "during-event": {
    sky: "linear-gradient(180deg, #020B1F 0%, #043251 60%, #0B5480 100%)",
    sea: "linear-gradient(180deg, #06304D 0%, #021526 100%)",
    line: "#FFD84D",
    brand: "#FFFFFF",
    lines: [
      ["Happening", "#FFD84D"],
      ["now", "#FFD84D"],
    ],
    shadow: "0 6px 0 rgba(0,0,0,0.4)",
    headlineSize: 164,
    headlineTop: 108,
    headlineStep: 146,
    clouds: [],
  },
  "post-event": {
    sky: "linear-gradient(180deg, #FFB52E 0%, #FFD271 55%, #FFF0C2 100%)",
    sea: "linear-gradient(180deg, #4A8FDB 0%, #255FAE 100%)",
    line: "#FFFFFF",
    brand: NAVY,
    lines: [
      ["That's a", NAVY],
      ["wrap", NAVY],
    ],
    shadow: "0 6px 0 rgba(4,50,81,0.55)",
    headlineSize: 164,
    headlineTop: 108,
    headlineStep: 146,
    clouds: [
      [-60, 420, 0.75, "#FFFFFF"],
      [1040, 412, 0.75, "#FFFFFF"],
    ],
  },
};

const stars: [number, number, number][] = [
  [96, 28, 3],
  [230, 20, 2],
  [372, 30, 3],
  [520, 22, 2],
  [640, 48, 3],
  [742, 92, 3],
  [800, 36, 2],
  [836, 150, 2],
  [1168, 48, 3],
  [1152, 352, 3],
  [900, 384, 3],
  [560, 352, 2],
  [640, 420, 3],
  [1060, 410, 2],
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
        <circle cx={992} cy={488} r={140} fill="#FFF3E6" fillOpacity={0.45} />
        <circle cx={992} cy={488} r={92} fill="#FFF3E6" />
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
        <circle cx={992} cy={520} r={170} fill="#FFB35C" fillOpacity={0.3} />
        <circle cx={992} cy={520} r={120} fill="#FFB35C" />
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
        <path
          d="M784 262L0 340L0 480L784 262L1200 320L1200 480Z"
          fill="#FFD84D"
          fillOpacity={0.22}
        />
        <path d="M680 490Q720 446 784 446Q848 446 892 490Z" fill="#01101F" />
        <path d="M762 290L806 290L822 456L746 456Z" fill="#F4F8FC" />
        <path
          d="M758 332L810 332L814 372L754 372ZM751 408L817 408L821 446L747 446Z"
          fill="#D8402F"
        />
        <circle cx={784} cy={262} r={40} fill="#FFD84D" fillOpacity={0.3} />
        <rect x={766} y={244} width={36} height={36} fill="#FFD84D" />
        <rect x={752} y={280} width={64} height={12} fill="#F4F8FC" />
        <path d="M758 244L784 216L810 244Z" fill="#D8402F" />
      </svg>
    );
  }

  if (phase === "post-event") {
    return (
      <svg
        width={1200}
        height={630}
        viewBox="0 0 1200 630"
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <path
          d="M960 488L-138 548L-138 428ZM960 488L-78 124L-32 12ZM960 488L141 -246L226 -331ZM960 488L484 -504L596 -550ZM960 488L900 -610L1020 -610ZM960 488L1324 -550L1436 -504ZM960 488L1694 -331L1779 -246ZM960 488L1952 12L1998 124ZM960 488L2058 428L2058 548Z"
          fill="#FFFFFF"
          fillOpacity={0.28}
        />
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
  const applyCard = phase === "registration-open";
  const [logoSrc, display, body] = await Promise.all([
    loadLogo(),
    loadFont("Londrina Solid", 900),
    loadFont("Inter", 700),
  ]);
  const fonts = [
    display && { name: "Londrina", data: display, weight: 900 as const },
    body && { name: "Inter", data: body, weight: 700 as const },
  ].filter((font) => !!font);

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
        {theme.clouds.map(([x, y, s, fill]) => (
          <Cloud key={`${x}-${y}`} x={x} y={y} s={s} color={fill} opacity={1} />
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
              top: 40,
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
              top: theme.headlineTop + index * theme.headlineStep,
              fontFamily: "Londrina",
              fontSize: theme.headlineSize,
              lineHeight: 1,
              color,
              whiteSpace: "nowrap",
              ...(color === NAVY ? {} : { textShadow: theme.shadow }),
            }}
          >
            {text}
          </div>
        ))}
        {applyCard ? (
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
        ) : null}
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
          {applyCard ? "Apply at" : eventVenue}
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
          {applyCard ? siteConfig.metadataBase.host : eventDatesLabel}
        </div>
        {applyCard ? (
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
