"use client";

// Triggers the browser print dialog so students can print or save their certificate as a PDF.
export default function PrintButton({ label = "Print / Save PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn print:hidden">
      {label}
    </button>
  );
}
