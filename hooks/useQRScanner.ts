import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Event } from "@/config/qr-code";
import { clarityEvent } from "@/lib/clarity";
import { CheckIn } from "@/lib/db/schema";
import { loadQRDecoder, watchForQRCodes } from "@/lib/qr-decoder";
import type { UserVerifyData } from "@/app/api/check-ins/verify/route";

export interface ShopRedeemData {
  type: "shop-redeem";
  userId: string;
  itemId: string;
  itemName: string;
  price: number;
}

import { useCameraPermission } from "./useCameraPermission";
import { useCheckInQueue, type QueuedCheckIn } from "./useCheckInQueue";

export interface CameraDevice {
  deviceId: string;
  label: string;
}

interface UseQRScannerProps {
  selectedEvent: Event | "";
  keepCameraOn: boolean;
  /** At the door, stop and ask for ID before each person is checked in. */
  confirmEach: boolean;
}

const STORAGE_KEY_CAMERA = "scanner-selected-camera";
// A code has to leave the picture for this long before it counts as a new scan.
const REPEAT_SCAN_MS = 2000;

async function openCamera(deviceId: string | null) {
  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  const backCamera = () =>
    navigator.mediaDevices.getUserMedia({
      video: { ...size, facingMode: "environment" },
    });
  if (!deviceId) return backCamera();

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { ...size, deviceId: { exact: deviceId } },
    });
  } catch (error) {
    // Safari can change camera ids between visits, so a saved one may be gone.
    const name = error instanceof DOMException ? error.name : "";
    if (name !== "OverconstrainedError" && name !== "NotFoundError")
      throw error;
    return backCamera();
  }
}

export const useQRScanner = ({
  selectedEvent,
  keepCameraOn,
  confirmEach,
}: UseQRScannerProps) => {
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [scanResult, setScanResult] = useState<"success" | "error" | null>(
    null,
  );
  const [lastUserId, setLastUserId] = useState<string | null>(null);
  const [scanData, setScanData] = useState<CheckIn[]>([]);
  const [scannedUserName, setScannedUserName] = useState<string | null>(null);
  const [availableCameras, setAvailableCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem(STORAGE_KEY_CAMERA);
    }
    return null;
  });
  
  // Hackathon confirmation dialog state
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [pendingUserData, setPendingUserData] = useState<UserVerifyData | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  // Shop redeem confirmation dialog state
  const [showShopRedeemDialog, setShowShopRedeemDialog] = useState(false);
  const [pendingShopRedeem, setPendingShopRedeem] = useState<ShopRedeemData | null>(null);
  const [isRedeemingShop, setIsRedeemingShop] = useState(false);
  
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isProcessing = useRef(false);
  // Goes up on every start and stop, so a camera that opens late is dropped.
  const cameraSession = useRef(0);
  const stopWatching = useRef<(() => void) | null>(null);
  const lastText = useRef("");
  // Kept per code, so two phones in the picture at once are not read in turns.
  const seenAt = useRef(new Map<string, number>());
  const { permissionState, requestPermission } = useCameraPermission();

  // Save selected camera to localStorage
  const handleCameraChange = useCallback((deviceId: string) => {
    setSelectedCameraId(deviceId);
    localStorage.setItem(STORAGE_KEY_CAMERA, deviceId);
  }, []);

  const successAudio = useRef<HTMLAudioElement | null>(null);
  const errorAudio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    successAudio.current = new Audio("/success.mp3");
    errorAudio.current = new Audio("/error.mp3");
  }, []);

  const playSound = useCallback(async (type: "success" | "error") => {
    try {
      const audio =
        type === "success" ? successAudio.current : errorAudio.current;
      if (audio) {
        audio.currentTime = 0;
        await audio.play();
      }
    } catch (error) {
      console.error(`Failed to play ${type} sound:`, error);
    }
  }, []);

  const stopCamera = useCallback((force = false) => {
    if (keepCameraOn && !force) return;
    try {
      cameraSession.current += 1;
      stopWatching.current?.();
      stopWatching.current = null;
      if (videoRef.current?.srcObject) {
        (videoRef.current.srcObject as MediaStream)
          .getTracks()
          .forEach((track) => track.stop());
        videoRef.current.srcObject = null;
      }
      setIsCameraOn(false);
    } catch (err) {
      console.error("Error stopping camera:", err);
      toast.error("Failed to stop camera");
    }
  }, [keepCameraOn]);

  const resumeScanning = () => {
    seenAt.current.set(lastText.current, Date.now());
    isProcessing.current = false;
  };

  const flash = (result: "success" | "error") => {
    void playSound(result);
    setScanResult(result);
    setTimeout(() => setScanResult(null), 500);
  };

  const {
    queue: checkInQueue,
    add: queueCheckIn,
    resend: resendCheckIn,
    remove: removeCheckIn,
  } = useCheckInQueue(selectedEvent, (ok, response) => {
    flash(ok ? "success" : "error");
    if (ok) clarityEvent("check_in_success");
    if (!response) return;
    setScanData(response.data ?? []);
    setScannedUserName(response.userName ?? null);
  });

  // Fetch user details for hackathon check-in verification
  const verifyUserForHackathon = async (userId: string): Promise<UserVerifyData | null> => {
    try {
      const response = await fetch(`/api/check-ins/verify?userId=${userId}`);
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.message || "Failed to verify user");
      }
      
      return data.data;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to verify user",
      );
      return null;
    }
  };

  // Saves a check-in the organizer confirmed in the dialog
  const performCheckIn = async (userId: string) => {
    try {
      const response = await fetch("/api/check-ins", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId,
          eventName: selectedEvent,
          // The dialog shows the consent warning, so confirming covers it.
          consentConfirmed: true,
        }),
      });

      const data = await response.json();
      setScanData(data.data || []);

      if (!response.ok) {
        throw new Error(data.message || "Failed to check in");
      }

      setScannedUserName(data.userName || "No name found");
      clarityEvent("check_in_success");
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to check in",
      );
      return false;
    }
  };

  const handleCheckIn = async (userId: string) => {
    if (selectedEvent !== "hackathon-check-in" || !confirmEach) {
      queueCheckIn(userId);
      stopCamera();
      return;
    }

    isProcessing.current = true;
    const userData = await verifyUserForHackathon(userId);
    if (userData) {
      setPendingUserId(userId);
      setPendingUserData(userData);
      setShowConfirmDialog(true);
    } else {
      flash("error");
      stopCamera();
      resumeScanning();
    }
  };

  // Confirm hackathon check-in from dialog
  const confirmHackathonCheckIn = async () => {
    if (!pendingUserId) return;
    
    setIsConfirming(true);
    const success = await performCheckIn(pendingUserId);

    flash(success ? "success" : "error");
    if (success) toast.success("Check-in successful!");

    setShowConfirmDialog(false);
    setPendingUserId(null);
    setPendingUserData(null);
    setIsConfirming(false);
    stopCamera();
    resumeScanning();
  };

  // Cancel hackathon check-in from dialog
  const cancelHackathonCheckIn = () => {
    setShowConfirmDialog(false);
    setPendingUserId(null);
    setPendingUserData(null);
    resumeScanning();
    stopCamera();
  };

  // Handle shop redeem QR code scan
  const handleShopRedeemScan = async (shopData: ShopRedeemData) => {
    // Verify the user exists first
    const userData = await verifyUserForHackathon(shopData.userId);
    if (userData) {
      setPendingShopRedeem(shopData);
      setPendingUserData(userData);
      setShowShopRedeemDialog(true);
    } else {
      void playSound("error");
      setScanResult("error");
      stopCamera();
      resumeScanning();
      setTimeout(() => setScanResult(null), 500);
    }
  };

  // Confirm shop redemption from dialog
  const confirmShopRedeem = async () => {
    if (!pendingShopRedeem) return;

    setIsRedeemingShop(true);
    try {
      const response = await fetch("/api/shop/redeem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: pendingShopRedeem.userId,
          itemId: pendingShopRedeem.itemId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to process redemption");
      }

      setScannedUserName(data.userName || "No name found");
      void playSound("success");
      setScanResult("success");
      toast.success(`Successfully redeemed ${pendingShopRedeem.itemName}!`);
    } catch (error) {
      void playSound("error");
      setScanResult("error");
      toast.error(
        error instanceof Error ? error.message : "Failed to process redemption",
      );
    } finally {
      setShowShopRedeemDialog(false);
      setPendingShopRedeem(null);
      setPendingUserData(null);
      setIsRedeemingShop(false);
      stopCamera();
      resumeScanning();
      setTimeout(() => setScanResult(null), 500);
    }
  };

  // Cancel shop redemption from dialog
  const cancelShopRedeem = () => {
    setShowShopRedeemDialog(false);
    setPendingShopRedeem(null);
    setPendingUserData(null);
    resumeScanning();
    stopCamera();
  };

  const handleChallengeSubmission = async (userData: {
    userId: string;
    challengeId: string;
  }) => {
    try {
      const response = await fetch("/api/challenges/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: userData.userId,
          challengeId: userData.challengeId,
        }),
      });

      const data = await response.json();
      setScanData([]); // Set scan data to nothing as it is a challenge check in

      if (!response.ok) {
        throw new Error(data.message || "Failed to submit challenge");
      }

      setScannedUserName(data.userName || "No name found");
      void playSound("success");
      setScanResult("success");
      toast.success("Challenge submission successful!");
    } catch (error) {
      void playSound("error");
      setScanResult("error");
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to process challenge submission",
      );
    } finally {
      stopCamera();
      resumeScanning();
      setTimeout(() => setScanResult(null), 500);
    }
  };

  const handleResetEvent = async (userId?: string, eventName?: string) => {
    const userIdToReset = userId || lastUserId;
    const eventNameToReset = eventName || selectedEvent;

    if (!userIdToReset) {
      toast.error("No user to reset");
      return;
    }

    if (!eventNameToReset) {
      toast.error("No event selected");
      return;
    }

    try {
      const response = await fetch("/api/check-ins", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: userIdToReset,
          eventName: eventNameToReset,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to reset event");
      }

      setScanData([
        ...scanData.filter(
          (checkIn) =>
            checkIn.userId !== userIdToReset ||
            checkIn.eventName !== eventNameToReset,
        ),
      ]);
      setScannedUserName(null);
      toast.success("Event reset successful!");
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to reset event",
      );
    }
  };

  const undoCheckIn = async (item: QueuedCheckIn) => {
    if (await handleResetEvent(item.userId)) removeCheckIn(item);
  };

  const handleScannedText = async (scannedText: string) => {
    if (isProcessing.current) return;

    const now = Date.now();
    const isRepeat =
      now - (seenAt.current.get(scannedText) ?? 0) < REPEAT_SCAN_MS;
    lastText.current = scannedText;
    seenAt.current.set(scannedText, now);
    if (isRepeat) return;

    let userId: string | undefined;
    let challengeId: string | undefined;
    let shopRedeemData: ShopRedeemData | undefined;

    // Determine QR code type
    if (scannedText.startsWith("https://app.hackcanada.org/profile/")) {
      // Regular profile URL
      userId = scannedText.split("/profile/")[1];
    } else {
      // JSON QR code (for challenges or shop redemption)
      try {
        const parsed = JSON.parse(scannedText);
        userId = parsed.userId;
        challengeId = parsed.challengeId;

        // Check if this is a shop-redeem QR code
        if (parsed.type === "shop-redeem") {
          shopRedeemData = parsed as ShopRedeemData;
        }
      } catch (e) {
        console.error("Failed to parse QR code JSON:", e);
      }
    }

    if (!userId) {
      void playSound("error");
      toast.error("Invalid QR code");
      setScanResult("error");
      setTimeout(() => setScanResult(null), 1000);
      return;
    }

    // Validate event-specific requirements
    if (selectedEvent === "challenge") {
      if (!challengeId) {
        void playSound("error");
        toast.error(
          "Please scan the challenge-specific QR code, not the profile QR code",
        );
        setScanResult("error");
        setTimeout(() => setScanResult(null), 1000);
        return;
      }
    }

    if (selectedEvent === "shop-redeem") {
      if (!shopRedeemData) {
        void playSound("error");
        toast.error(
          "Please scan a shop redemption QR code from a hacker's shop page",
        );
        setScanResult("error");
        setTimeout(() => setScanResult(null), 1000);
        return;
      }
    }

    setLastUserId(userId);

    if (selectedEvent === "challenge") {
      isProcessing.current = true;
      await handleChallengeSubmission({
        userId,
        challengeId: challengeId!,
      });
    } else if (selectedEvent === "shop-redeem") {
      isProcessing.current = true;
      await handleShopRedeemScan(shopRedeemData!);
    } else {
      await handleCheckIn(userId);
    }
  };

  // The camera outlives a render, so it reads the current handler from here.
  const onScannedText = useRef(handleScannedText);
  useEffect(() => {
    onScannedText.current = handleScannedText;
  });

  const startCamera = useCallback(async (deviceId: string | null) => {
    const video = videoRef.current;
    if (!video) return;

    const session = ++cameraSession.current;
    setStartingCamera(true);

    const opening = openCamera(deviceId);
    const release = () =>
      opening.then(
        (stream) => stream.getTracks().forEach((track) => track.stop()),
        () => {},
      );

    try {
      const [stream] = await Promise.all([opening, loadQRDecoder()]);
      if (session !== cameraSession.current) return void release();

      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (session !== cameraSession.current) return void release();

      seenAt.current.clear();
      stopWatching.current = watchForQRCodes(
        video,
        (text) => void onScannedText.current(text),
        () => isProcessing.current,
      );
      setIsCameraOn(true);

      const devices = await navigator.mediaDevices.enumerateDevices();
      setAvailableCameras(
        devices
          .filter((device) => device.kind === "videoinput")
          .map((device, index) => ({
            deviceId: device.deviceId,
            label: device.label || `Camera ${index + 1}`,
          })),
      );
      setSelectedCameraId(
        stream.getVideoTracks()[0]?.getSettings().deviceId ?? deviceId,
      );
    } catch (err) {
      void release();
      if (session !== cameraSession.current) return;
      console.error("Scanner error:", err);
      toast.error(
        "Failed to start the scanner. Check your connection and camera permission, then try again.",
      );
      setIsCameraOn(false);
    } finally {
      if (session === cameraSession.current) setStartingCamera(false);
    }
  }, []);

  // Open the camera as soon as we may, and always release it on the way out.
  useEffect(() => {
    if (permissionState !== "granted") return;
    const video = videoRef.current;
    void startCamera(localStorage.getItem(STORAGE_KEY_CAMERA));

    return () => {
      cameraSession.current += 1;
      stopWatching.current?.();
      (video?.srcObject as MediaStream | null)
        ?.getTracks()
        .forEach((track) => track.stop());
    };
  }, [permissionState, startCamera]);

  const handleToggleCamera = async () => {
    if (isCameraOn) {
      stopCamera(true);
    } else {
      await startCamera(selectedCameraId);
    }
  };

  const switchCamera = (deviceId: string) => {
    handleCameraChange(deviceId);
    if (!isCameraOn) return;
    stopCamera(true);
    void startCamera(deviceId);
  };

  return {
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
    // Hackathon confirmation dialog
    showConfirmDialog,
    pendingUserData,
    isConfirming,
    confirmHackathonCheckIn,
    cancelHackathonCheckIn,
    // Shop redeem confirmation dialog
    showShopRedeemDialog,
    pendingShopRedeem,
    isRedeemingShop,
    confirmShopRedeem,
    cancelShopRedeem,
  };
};
