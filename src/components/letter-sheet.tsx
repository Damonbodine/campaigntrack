import type { Letter } from "@/convex/lib/letters";
import { cn } from "@/lib/utils";

interface LetterSheetProps {
  letter: Letter;
  className?: string;
  /** Adds a page break after this sheet when printing several. */
  breakAfter?: boolean;
}

/**
 * One letter on US Letter paper. Light colors are hard-coded (not theme
 * tokens) because this is paper, and it has to print the same in dark mode.
 */
export function LetterSheet({ letter, className, breakAfter = true }: LetterSheetProps) {
  return (
    <article
      className={cn(
        "print-sheet mx-auto w-full max-w-[8.5in] bg-white text-neutral-900 shadow-xl ring-1 ring-black/5 rounded-sm",
        "px-6 py-8 sm:px-[0.75in] sm:py-[0.7in] sm:min-h-[11in]",
        "font-serif text-[15px] leading-relaxed sm:text-[11.5pt]",
        breakAfter && "print-break",
        className
      )}
    >
      {/* Letterhead */}
      <header className="flex flex-col gap-1 border-b border-neutral-300 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-sans text-lg font-semibold tracking-tight text-neutral-900">{letter.org.name}</p>
          {letter.org.addressLines.map((line) => (
            <p key={line} className="font-sans text-xs text-neutral-600">
              {line}
            </p>
          ))}
        </div>
        {letter.org.contactLine && (
          <p className="font-sans text-xs text-neutral-600">{letter.org.contactLine}</p>
        )}
      </header>

      <p className="mt-6 text-neutral-800">{letter.date}</p>

      {/* Recipient block, positioned to show through a #10 window envelope */}
      {letter.recipientLines.length > 0 && (
        <address className="mt-5 not-italic leading-snug text-neutral-900 sm:min-h-[1in]">
          {letter.recipientLines.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </address>
      )}

      {letter.kind === "statement" && (
        <p className="mt-4 font-sans text-sm font-semibold uppercase tracking-wide text-neutral-700">
          {letter.subject}
        </p>
      )}

      <div className="mt-6 space-y-4">
        {letter.body.map((p, i) => (
          <p key={i} className="whitespace-pre-line">
            {p}
          </p>
        ))}
      </div>

      {/* Signature */}
      <div className="mt-10 print-avoid-break">
        <div className="h-10" aria-hidden />
        {letter.signerName ? (
          <>
            <p className="font-medium">{letter.signerName}</p>
            {letter.signerTitle && <p className="text-neutral-700">{letter.signerTitle}</p>}
          </>
        ) : (
          <p className="font-sans text-xs text-amber-700 print:hidden">
            Add a signer name in Settings, Organization.
          </p>
        )}
      </div>

      {/* Gift details (acknowledgment) */}
      {letter.details.length > 0 && (
        <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded border border-neutral-300 px-4 py-3 font-sans text-sm print-avoid-break">
          {letter.details.map((d) => (
            <div key={d.label} className="contents">
              <dt className="text-neutral-600">{d.label}</dt>
              <dd className="font-medium text-neutral-900">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* Ledger (statement) */}
      {letter.ledger.length > 0 && (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full border-collapse font-sans text-[13px] sm:text-[9.5pt]">
            <thead>
              <tr className="border-b border-neutral-400 text-left text-neutral-700">
                <th className="py-1.5 pr-3 font-semibold">Date</th>
                <th className="py-1.5 pr-3 font-semibold">Gift</th>
                <th className="py-1.5 pr-3 font-semibold">Method</th>
                <th className="py-1.5 pr-3 text-right font-semibold">Amount</th>
                <th className="py-1.5 text-right font-semibold">Goods/services</th>
              </tr>
            </thead>
            <tbody>
              {letter.ledger.map((l, i) => (
                <tr key={i} className="border-b border-neutral-200 align-top print-avoid-break">
                  <td className="py-1.5 pr-3 whitespace-nowrap">{l.date}</td>
                  <td className="py-1.5 pr-3">{l.description}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{l.method}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">{l.amount}</td>
                  <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{l.goods}</td>
                </tr>
              ))}
            </tbody>
            {letter.ledgerTotals && (
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={3} className="pt-2 pr-3">
                    Total
                  </td>
                  <td className="pt-2 pr-3 text-right tabular-nums">{letter.ledgerTotals.gifts}</td>
                  <td className="pt-2 text-right tabular-nums">{letter.ledgerTotals.goods}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      <p className="mt-6 font-sans text-[13px] leading-relaxed text-neutral-800 sm:text-[9.5pt] print-avoid-break">
        {letter.disclosure}
      </p>
      {letter.footer && (
        <p className="mt-3 font-sans text-xs leading-relaxed text-neutral-600 sm:text-[8.5pt]">{letter.footer}</p>
      )}
    </article>
  );
}
