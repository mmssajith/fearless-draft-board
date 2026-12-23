"use client";

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="rounded-md bg-black px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 print:hidden"
    >
      Print this page
    </button>
  );
}
