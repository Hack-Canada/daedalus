"use client";

export function PrintButton() {
  return (
    <button type="button" className="h-11 rounded-lg bg-black px-5 font-medium text-white" onClick={() => window.print()}>
      Print sheets
    </button>
  );
}
