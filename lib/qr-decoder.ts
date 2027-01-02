import {
  prepareZXingModule,
  purgeZXingModule,
  readBarcodes,
} from "zxing-wasm/reader";

const FRAME_SIZE = 720;
const MS_BETWEEN_FRAMES = 60;

/** Downloads the decoder. Safe to call early and more than once. */
export async function loadQRDecoder() {
  try {
    await prepareZXingModule({
      overrides: {
        // Served from our own build, so scanning never waits on a third-party CDN.
        locateFile: (path: string, prefix: string) =>
          path.endsWith(".wasm")
            ? new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url)
                .href
            : prefix + path,
      },
      equalityFn: () => true,
      fireImmediately: true,
    });
  } catch (error) {
    // Otherwise the failed download stays cached and every retry fails too.
    purgeZXingModule();
    throw error;
  }
}

async function readFrame(
  video: HTMLVideoElement,
  context: CanvasRenderingContext2D,
) {
  const side = Math.min(video.videoWidth, video.videoHeight);
  if (!side || video.readyState < video.HAVE_CURRENT_DATA) return null;

  // The preview is a centred square, so read only what the person can see.
  const size = Math.min(side, FRAME_SIZE);
  if (context.canvas.width !== size) {
    context.canvas.width = size;
    context.canvas.height = size;
  }
  context.drawImage(
    video,
    (video.videoWidth - side) / 2,
    (video.videoHeight - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );

  const [code] = await readBarcodes(context.getImageData(0, 0, size, size), {
    formats: ["QRCode"],
    maxNumberOfSymbols: 1,
  });
  return code?.isValid ? code.text : null;
}

/** Reads QR codes from a playing video until the returned function is called. */
export function watchForQRCodes(
  video: HTMLVideoElement,
  onText: (text: string) => void,
  isPaused: () => boolean,
) {
  const context = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable");

  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;

  const tick = async () => {
    if (!isPaused()) {
      const text = await readFrame(video, context).catch((error) => {
        console.error("Failed to read a camera frame:", error);
        return null;
      });
      if (stopped) return;
      if (text) onText(text);
    }
    timer = setTimeout(tick, MS_BETWEEN_FRAMES);
  };
  void tick();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
