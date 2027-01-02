"use client";

import { useState } from "react";
import { Loader2, Trash2, SwitchCamera } from "lucide-react";

import { Event } from "@/config/qr-code";
import { cn, formatDate } from "@/lib/utils";
import { useQRScanner } from "@/hooks/useQRScanner";
import { Checkbox } from "@/components/ui/checkbox";
import { CameraPermissionPrompt } from "./CameraPermissionPrompt";
import { CheckInQueue } from "./CheckInQueue";
import { HackathonConfirmDialog } from "./HackathonConfirmDialog";
import { ShopRedeemConfirmDialog } from "./ShopRedeemConfirmDialog";

// Renamed when the default became on. The old key saved "off" without being asked.
const STORAGE_KEY_KEEP_CAMERA = "scanner-keep-camera";
const STORAGE_KEY_CONFIRM_EACH = "scanner-confirm-each";

interface ScannerProps {
  selectedEvent: Event;
}

export function Scanner({ selectedEvent }: ScannerProps) {
  const [keepCameraOn, setKeepCameraOn] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem(STORAGE_KEY_KEEP_CAMERA) !== "false";
    }
    return true;
  });

  const [confirmEach, setConfirmEach] = useState(
    () =>
      typeof window !== "undefined" &&
      localStorage.getItem(STORAGE_KEY_CONFIRM_EACH) === "true",
  );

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
    scannedUserName,
    checkInQueue,
    resendCheckIn,
    removeCheckIn,
    undoCheckIn,
    availableCameras,
    selectedCameraId,
    switchCamera,
    showConfirmDialog,
    pendingUserData,
    isConfirming,
    confirmHackathonCheckIn,
    cancelHackathonCheckIn,
    showShopRedeemDialog,
    pendingShopRedeem,
    isRedeemingShop,
    confirmShopRedeem,
    cancelShopRedeem,
  } = useQRScanner({
    selectedEvent,
    keepCameraOn,
    confirmEach,
  });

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

      {/* Show camera permission prompt if not granted */}
      {permissionState !== "granted" ? (
        <CameraPermissionPrompt
          permissionState={permissionState}
          onRequestPermission={requestPermission}
        />
      ) : (
        <div className="relative flex flex-col items-center gap-4">
          {/* Camera container */}
          <div className="group relative mx-auto w-full max-w-96 rounded-2xl border border-border bg-surface p-2 shadow-card">
            <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-xl">
              <video
                ref={videoRef}
                style={{
                  aspectRatio: "1 / 1",
                  objectFit: "cover",
                  width: "100%",
                  height: "100%",
                }}
                className={cn(
                  "absolute inset-0 scale-x-0 scale-y-0 rounded-[50px] bg-black transition-all duration-500",
                  {
                    "scale-x-100 scale-y-100 rounded-none": isCameraOn,
                  },
                )}
              />
              <button
                onClick={handleToggleCamera}
                className={cn(
                  "flex h-full w-full items-center justify-center bg-backgroundMuted text-lg font-semibold text-textPrimary/70 transition hover:text-textPrimary",
                  {
                    "opacity-0": isCameraOn,
                  },
                )}
              >
                {startingCamera ? (
                  <Loader2 className="size-8 animate-spin" />
                ) : !isCameraOn ? (
                  "Turn on camera"
                ) : null}
              </button>

              {/* Camera switch button - only show when camera is on and multiple cameras available */}
              {isCameraOn && availableCameras.length > 1 && (
                <button
                  onClick={() => {
                    const currentIndex = availableCameras.findIndex(
                      (c) => c.deviceId === selectedCameraId
                    );
                    const nextIndex = (currentIndex + 1) % availableCameras.length;
                    switchCamera(availableCameras[nextIndex].deviceId);
                  }}
                  className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-sm transition hover:bg-black/80"
                  title="Switch Camera"
                >
                  <SwitchCamera className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>

          {/* Camera selector dropdown - show when multiple cameras available */}
          {availableCameras.length > 1 && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-textSecondary">Camera:</span>
              <select
                value={selectedCameraId || ""}
                onChange={(e) => switchCamera(e.target.value)}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-textPrimary focus:border-primary focus:outline-none"
              >
                {availableCameras.map((camera) => (
                  <option key={camera.deviceId} value={camera.deviceId}>
                    {camera.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <CheckInQueue
        queue={checkInQueue}
        onConsent={(item) => resendCheckIn(item, true)}
        onRetry={resendCheckIn}
        onDismiss={removeCheckIn}
        onUndo={undoCheckIn}
      />

      {/* Settings */}
      <div className="border-border bg-surface shadow-card flex flex-col gap-4 rounded-2xl border p-4 md:px-5">
        <div className="flex items-center gap-2">
          <Checkbox
            id="keep-camera-on"
            checked={keepCameraOn}
            onCheckedChange={(value: boolean | "indeterminate") => {
              setKeepCameraOn(!!value);
              localStorage.setItem(STORAGE_KEY_KEEP_CAMERA, String(!!value));
            }}
          />
          <label htmlFor="keep-camera-on" className="text-textPrimary text-sm">
            Keep the camera on after each scan
          </label>
        </div>
        {selectedEvent === "hackathon-check-in" && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="confirm-each"
              checked={confirmEach}
              onCheckedChange={(value: boolean | "indeterminate") => {
                setConfirmEach(!!value);
                localStorage.setItem(STORAGE_KEY_CONFIRM_EACH, String(!!value));
              }}
            />
            <label htmlFor="confirm-each" className="text-textPrimary text-sm">
              Stop to check ID before each check-in
            </label>
          </div>
        )}
      </div>

      {scannedUserName && checkInQueue.length === 0 && (
        <div className="bg-mint mt-4 rounded-2xl p-4 text-center">
          <p className="text-success text-base font-bold">
            Scanned{" "}
            <span className="text-textPrimary">{scannedUserName}</span>
          </p>
        </div>
      )}

      {scanData.length > 0 && (
        <div className="mt-4 md:mt-6">
          <h3 className="text-textPrimary mb-3 text-base font-bold">
            {checkInQueue.length > 0 && scannedUserName
              ? `Check-in history for ${scannedUserName}`
              : "Check-in history"}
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

      {/* Shop Redeem Confirmation Dialog */}
      {pendingShopRedeem && pendingUserData && (
        <ShopRedeemConfirmDialog
          shopData={pendingShopRedeem}
          userData={pendingUserData}
          isOpen={showShopRedeemDialog}
          isLoading={isRedeemingShop}
          onConfirm={confirmShopRedeem}
          onCancel={cancelShopRedeem}
        />
      )}
    </>
  );
}
