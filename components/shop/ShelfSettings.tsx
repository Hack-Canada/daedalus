"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { CATEGORIES } from "@/config/shop";
import { messageOf, postJson } from "@/lib/beaver/api";
import { refreshPage } from "@/lib/beaver/refresh";
import type { StoreItem } from "@/lib/db/queries/shop";
import {
  BeaverDialogContent,
  Dialog,
  DialogTrigger,
} from "@/components/beaver/BeaverDialog";
import { btn, field, fieldLabel } from "@/components/beaver/styles";

/** Organizer only: which shelf an item sits on, and whether it's featured. */
export function ShelfSettings({ item }: { item: StoreItem }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const { message } = await postJson("/api/shop/shelf", {
        itemId: item.id,
        category: form.get("category"),
        featured: form.get("featured") === "on",
      });
      toast.success(message);
      setOpen(false);
      refreshPage();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label={`Shelf settings for ${item.name}`}
        className="focus-visible:outline-bv-link absolute bottom-3 left-3 z-10 grid size-10 place-items-center rounded-full bg-white/90 text-[#1f2937] hover:bg-white focus-visible:outline-2"
      >
        <SlidersHorizontal className="size-4" aria-hidden />
      </DialogTrigger>
      <BeaverDialogContent
        title={`Where does ${item.name} go?`}
        description="Prices and stock are still set in Admin."
      >
        <form onSubmit={save} className="space-y-4">
          <label className="block space-y-1.5">
            <span className={fieldLabel}>Shelf</span>
            <select
              name="category"
              defaultValue={item.category}
              className={field}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-3 text-[15px]">
            <input
              type="checkbox"
              name="featured"
              defaultChecked={item.featured}
              className="size-5 accent-[#0092ff]"
            />
            Show in Featured Items
          </label>
          <button disabled={busy} className={btn("primary", "md", "w-full")}>
            {busy ? "Saving…" : "Save shelf"}
          </button>
        </form>
      </BeaverDialogContent>
    </Dialog>
  );
}
