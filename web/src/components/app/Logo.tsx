// BiteAhead mark (public/brand/biteahead.svg). A plain <img>: next/image refuses SVGs by default.
export function LogoMark({ className = "size-9" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/biteahead.svg" alt="" width={256} height={256} aria-hidden className={`${className} rounded-[28%]`} />;
}
