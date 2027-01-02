import { HACKATHON_PHASES } from "./phases";
import { assertPhaseShareCopy, ogImagePath, phaseShareCopy } from "./phase-copy";

assertPhaseShareCopy();

for (const phase of HACKATHON_PHASES) {
  const copy = phaseShareCopy[phase];
  if (!copy.ogTitle || !copy.ogAlt) {
    throw new Error(`phase copy missing OG title/alt for ${phase}`);
  }
  if (ogImagePath(phase) !== `/api/og?phase=${phase}`) {
    throw new Error(`og image path must include ${phase}`);
  }
}

console.log("phase-copy.check: ok");
