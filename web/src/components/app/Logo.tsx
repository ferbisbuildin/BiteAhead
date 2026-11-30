/* eslint-disable @next/next/no-img-element */
// BiteAhead mark: a covered dish on an orange tile with a bite taken out of the corner.
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return <img src="/icon.svg" alt="" aria-hidden className={className} />;
}
