"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-full border border-black/20 px-5 py-2.5 text-sm font-medium hover:bg-black/5 print:hidden"
    >
      Print
    </button>
  );
}
