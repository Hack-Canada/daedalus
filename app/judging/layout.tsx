import type { Metadata } from "next";

import "./floor.css";

import { NoReplay } from "@/components/judging/NoReplay";

export const metadata: Metadata = {
  title: "Judging",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function JudgingLayout({ children }: { children: React.ReactNode }) {
  return <NoReplay>{children}</NoReplay>;
}
