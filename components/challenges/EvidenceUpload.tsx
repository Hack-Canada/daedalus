"use client";

import { useRef, useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";

import {
  EVIDENCE_ACCEPT,
  EVIDENCE_LABELS,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_FILES,
  EVIDENCE_MAX_MB,
  evidenceType,
  formatBytes,
} from "@/config/evidence";
import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import { cn } from "@/lib/utils";
import { btn, chip } from "@/components/beaver/styles";

type Item = {
  id: string;
  file: File;
  progress: number;
  key?: string;
  error?: string;
};

/** XHR rather than fetch, because fetch can't report upload progress. */
function put(
  url: string,
  file: File,
  type: string,
  onProgress: (n: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) =>
      onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () =>
      xhr.status < 300
        ? resolve()
        : reject(new Error("The upload was refused"));
    xhr.onerror = () => reject(new Error("The upload didn't go through"));
    xhr.send(file);
  });
}

export function EvidenceUpload({ challengeId }: { challengeId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = (id: string, patch: Partial<Item>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  async function upload(item: Item) {
    update(item.id, { error: undefined, progress: 0 });
    try {
      const { data } = await postJson<{
        key: string;
        url: string;
        type: string;
      }>("/api/challenges/evidence/upload-url", {
        challengeId,
        name: item.file.name,
        size: item.file.size,
      });
      await put(data.url, item.file, data.type, (progress) =>
        update(item.id, { progress }),
      );
      update(item.id, { key: data.key, progress: 100 });
    } catch (error) {
      update(item.id, { error: messageOf(error) });
    }
  }

  function add(files: FileList | null) {
    if (!files) return;
    const room = EVIDENCE_MAX_FILES - items.length;
    const picked = [...files];
    if (picked.length > room)
      toast.error(`You can add up to ${EVIDENCE_MAX_FILES} files`);
    const good = picked.slice(0, room).filter((file) => {
      const problem = !evidenceType(file.name)
        ? "isn't a photo or video we can use"
        : file.size > EVIDENCE_MAX_BYTES
          ? `is over ${EVIDENCE_MAX_MB} MB`
          : file.size === 0
            ? "is empty"
            : null;
      if (problem) toast.error(`${file.name} ${problem}`);
      return !problem;
    });
    const added = good.map((file) => ({
      id: crypto.randomUUID(),
      file,
      progress: 0,
    }));
    setItems((list) => [...list, ...added]);
    added.forEach(upload);
  }

  async function submit() {
    setBusy(true);
    try {
      await postJson("/api/challenges/evidence", {
        challengeId,
        files: items.map((i) => ({ key: i.key, name: i.file.name })),
      });
      refreshPage();
    } catch (error) {
      toast.error(messageOf(error));
      setBusy(false);
    }
  }

  const ready = items.length > 0 && items.every((i) => i.key);
  const full = items.length >= EVIDENCE_MAX_FILES;

  return (
    <div className="space-y-3">
      {!full && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            add(e.dataTransfer.files);
          }}
          className={cn(
            "border-bv-blue bg-bv-wash flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 text-center transition-colors",
            items.length ? "py-5" : "min-h-[320px] py-10",
            over && "bg-bv-soft",
          )}
        >
          {!items.length && (
            <span className="bg-bv-soft text-bv-deep grid size-[50px] place-items-center rounded-xl">
              <Upload className="size-6" aria-hidden />
            </span>
          )}
          <p className="text-bv-text font-semibold">
            {items.length ? "Drop more files here" : "Drag and drop files here"}
          </p>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={btn("primary", items.length ? "sm" : "md")}
          >
            Browse files
          </button>
          {!items.length && (
            <p className="flex flex-wrap justify-center gap-1.5">
              {EVIDENCE_LABELS.map((l) => (
                <span key={l} className={chip("soft", "text-[10px] font-bold")}>
                  {l}
                </span>
              ))}
            </p>
          )}
          <input
            ref={input}
            type="file"
            multiple
            accept={EVIDENCE_ACCEPT}
            aria-label="Add photos or videos"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {items.length > 0 && (
        <ul className="space-y-2.5">
          {items.map((item) => (
            <li
              key={item.id}
              className="bg-bv-wash flex items-center gap-3 rounded-xl p-3"
            >
              <span className="bg-bv-soft font-data text-bv-deep rounded-[10px] px-2.5 py-2.5 text-[11px] leading-none font-bold">
                {evidenceType(item.file.name)?.startsWith("video")
                  ? "VID"
                  : "IMG"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-bv-text truncate text-sm font-semibold">
                  {item.file.name}
                </p>
                {item.error ? (
                  <p className="text-bv-bad-ink text-xs" role="alert">
                    {item.error}.{" "}
                    <button
                      type="button"
                      onClick={() => upload(item)}
                      className="font-semibold underline"
                    >
                      Try again
                    </button>
                  </p>
                ) : (
                  <>
                    <p className="font-data text-bv-muted text-[11px]">
                      {formatBytes(item.file.size)},{" "}
                      {item.key ? "uploaded" : `${item.progress}%`}
                    </p>
                    <div className="bg-bv-line mt-1.5 h-1.5 overflow-hidden rounded-full">
                      <div
                        className="bg-bv-blue h-full rounded-full transition-[width]"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  </>
                )}
              </div>
              <button
                type="button"
                aria-label={`Remove ${item.file.name}`}
                onClick={() =>
                  setItems((list) => list.filter((i) => i.id !== item.id))
                }
                className="text-bv-muted hover:bg-bv-soft hover:text-bv-text focus-visible:outline-bv-link grid size-9 shrink-0 place-items-center rounded-full focus-visible:outline-2"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={!ready || busy}
        className={btn("primary", "md", "w-full")}
      >
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Submit evidence
      </button>
      {!items.length && (
        <p className="text-bv-muted text-xs">
          Add at least one file to submit.
        </p>
      )}
    </div>
  );
}
