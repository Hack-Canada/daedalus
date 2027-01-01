"use client";

import { useState, useEffect } from "react";
import { Camera, Check, Loader2, SwitchCamera, Trash2, X } from "lucide-react";

import { Event } from "@/config/qr-code";
import { cn, formatDate } from "@/lib/utils";
import { useQRScanner } from "@/hooks/useQRScanner";
import { Checkbox } from "@/components/ui/checkbox";
import { field } from "@/components/beaver/styles";
import { CameraPermissionPrompt } from "./CameraPermissionPrompt";
import { HackathonConfirmDialog } from "./HackathonConfirmDialog";
import { OrderHandoverDialog } from "./OrderHandoverDialog";

const STORAGE_KEY_KEEP_CAMERA = "scanner-keep-camera-on";

interface ScannerProps {
  selectedEvent: Event;
}

export function Scanner({ selectedEvent }: ScannerProps) {
  const [keepCameraOn, setKeepCameraOn] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY_KEEP_CAMERA);
      return saved === "true";
    }
    return false;
  });

  const {
    isCameraOn,
    videoRef,
    handleToggleCamera,
    scanResult,
    permissionState,
    requestPermission,
    startingCamera,
    handleResetEvent,
    scanData,
    availableCameras,
    selectedCameraId,
    switchCamera,
    showConfirmDialog,
    pendingUserData,
    isConfirming,
    confirmHackathonCheckIn,
    cancelHackathonCheckIn,
    outcome,
    pendingOrder,
    isRedeemingShop,
    confirmOrder,
    cancelOrder,
  } = useQRScanner({
    selectedEvent,
    keepCameraOn,
  });

  // Save keepCameraOn to localStorage when it changes
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_KEEP_CAMERA, String(keepCameraOn));
  }, [keepCameraOn]);

  return (
    <>
      {/* Visual feedback overlay */}
      {scanResult && (
        <div
          className={`animate-flash fixed inset-0 z-50 pointer-events-none duration-500 ${
            scanResult === "success" ? "bg-success/30" : "bg-error/30"
          }`}
        />
      )}

      {permissionState !== "granted" ? (
        <CameraPermissionPrompt
          permissionState={permissionState}
          onRequestPermission={requestPermission}
        />
      ) : (
        <div className="mx-auto flex w-full max-w-[420px] flex-col gap-4">
          <div className="relative aspect-square w-full overflow-hidden rounded-[28px] bg-[#1f2937]">
            <video
              ref={videoRef}
              playsInline
              muted
              className={cn(
                "absolute inset-0 size-full object-cover transition-opacity duration-300",
                isCameraOn ? "opacity-100" : "opacity-0",
              )}
            />
            {/* Corner brackets show where to hold the code */}
            <div aria-hidden className="pointer-events-none absolute inset-[13%]">
              {[
                "top-0 left-0 border-t-[5px] border-l-[5px] rounded-tl-3xl",
                "top-0 right-0 border-t-[5px] border-r-[5px] rounded-tr-3xl",
                "bottom-0 left-0 border-b-[5px] border-l-[5px] rounded-bl-3xl",
                "right-0 bottom-0 border-r-[5px] border-b-[5px] rounded-br-3xl",
              ].map((corner) => (
                <span
                  key={corner}
                  className={cn(
                    "absolute size-14 transition-colors duration-150",
                    scanResult === "success"
                      ? "border-[#5fe09a]"
                      : scanResult === "error"
                        ? "border-bv-red"
                        : "border-bv-blue",
                    corner,
                  )}
                />
              ))}
            </div>
            {!isCameraOn && (
              <button
                type="button"
                onClick={handleToggleCamera}
                disabled={startingCamera}
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 font-data text-sm font-bold text-white focus-visible:outline-2 focus-visible:-outline-offset-8 focus-visible:outline-white"
              >
                <span className="grid size-16 place-items-center rounded-full bg-bv-blue">
                  {startingCamera ? (
                    <Loader2 className="size-7 animate-spin" aria-hidden />
                  ) : (
                    <Camera className="size-7" aria-hidden />
                  )}
                </span>
                {startingCamera ? "Starting camera" : "Start scanning"}
              </button>
            )}
            {isCameraOn && (
              <div className="absolute inset-x-3 bottom-3 flex justify-between">
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  className="h-11 rounded-full bg-black/70 px-4 font-data text-xs font-bold text-white hover:bg-black/85"
                >
                  Stop camera
                </button>
                {availableCameras.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const at = availableCameras.findIndex(
                        (c) => c.deviceId === selectedCameraId,
                      );
                      switchCamera(
                        availableCameras[(at + 1) % availableCameras.length]
                          .deviceId,
                      );
                    }}
                    aria-label="Use the other camera"
                    className="grid size-11 place-items-center rounded-full bg-black/70 text-white hover:bg-black/85"
                  >
                    <SwitchCamera className="size-5" aria-hidden />
                  </button>
                )}
              </div>
            )}
          </div>

          {outcome && (
            <div
              role="status"
              className={cn(
                "flex items-start gap-3 rounded-2xl p-4",
                outcome.ok
                  ? "bg-bv-ok text-bv-ok-ink"
                  : "bg-bv-bad text-bv-bad-ink",
              )}
            >
              {outcome.ok ? (
                <Check className="mt-0.5 size-6 shrink-0" strokeWidth={3} aria-hidden />
              ) : (
                <X className="mt-0.5 size-6 shrink-0" strokeWidth={3} aria-hidden />
              )}
              <div className="min-w-0">
                <p className="text-lg leading-tight font-bold">{outcome.title}</p>
                <p className="mt-0.5 text-[15px]">{outcome.detail}</p>
              </div>
            </div>
          )}

          <label
            htmlFor="keep-camera-on"
            className="flex min-h-11 items-center gap-3 text-[15px] text-bv-text"
          >
            <Checkbox
              id="keep-camera-on"
              checked={keepCameraOn}
              onCheckedChange={(value: boolean | "indeterminate") =>
                setKeepCameraOn(!!value)
              }
            />
            Keep the camera on after each scan
          </label>
          {availableCameras.length > 1 && (
            <label className="flex items-center gap-3 text-sm text-bv-muted">
              Camera
              <select
                value={selectedCameraId || ""}
                onChange={(e) => switchCamera(e.target.value)}
                className={cn(field, "h-10")}
              >
                {availableCameras.map((camera) => (
                  <option key={camera.deviceId} value={camera.deviceId}>
                    {camera.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {scanData.length > 0 && (
        <div className="mx-auto w-full max-w-[420px]">
          <h3 className="text-textPrimary mb-3 text-base font-bold">
            Check-in history
          </h3>
          <div className="space-y-2">
            {scanData.map((checkIn) => (
              <div
                key={checkIn.id}
                className="border-border bg-surface flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
              >
                <div className="flex flex-1 items-center justify-between">
                  <span className="text-textPrimary font-medium first-letter:uppercase">
                    {checkIn.eventName.split("-").join(" ")}
                  </span>
                  <span className="text-textMuted text-sm">
                    {formatDate(checkIn.createdAt)}
                  </span>
                </div>
                <button
                  onClick={() =>
                    handleResetEvent(checkIn.userId, checkIn.eventName)
                  }
                  className="text-textMuted hover:text-error rounded-md p-1 transition-colors"
                  title="Delete check-in"
                  aria-label="Delete check-in"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hackathon Check-In Confirmation Dialog */}
      {pendingUserData && (
        <HackathonConfirmDialog
          userData={pendingUserData}
          isOpen={showConfirmDialog}
          isLoading={isConfirming}
          onConfirm={confirmHackathonCheckIn}
          onCancel={cancelHackathonCheckIn}
        />
      )}

      {pendingOrder && (
        <OrderHandoverDialog
          order={pendingOrder.preview}
          busy={isRedeemingShop}
          onConfirm={confirmOrder}
          onCancel={cancelOrder}
        />
      )}
    </>
  );
}
