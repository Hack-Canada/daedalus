"use client";

import { QRCodeSVG } from "qrcode.react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import type { WalletDesign } from "@/lib/wallet/pass";

import { PassCard } from "./PassCard";

export function PassPreview({
  name,
  role,
  design,
  roleLabel,
  profileUrl,
  school,
  points,
}: {
  name: string;
  role: string;
  design?: WalletDesign;
  roleLabel: string;
  profileUrl: string;
  school?: string;
  points?: number;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[400px] flex-col gap-3">
      <PassCard
        name={name}
        role={role}
        design={design}
        profileUrl={profileUrl}
        school={school}
        points={points}
      />
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="outline"
            className="h-12 w-full border-border bg-surface text-textPrimary hover:bg-backgroundMuted"
          >
            Enlarge QR
          </Button>
        </DialogTrigger>
        <DialogContent className="flex max-w-sm flex-col items-center bg-white text-[#0f2233]">
          <DialogHeader className="items-center text-center">
            <DialogTitle className="text-[#0f2233]">{roleLabel}</DialogTitle>
          </DialogHeader>
          <div className="rounded-2xl bg-white p-3">
            <QRCodeSVG
              value={profileUrl}
              size={280}
              level="M"
              marginSize={2}
              bgColor="#ffffff"
              fgColor="#111111"
            />
          </div>
          <p className="text-center text-sm text-[#3b4a5a]">{name}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
