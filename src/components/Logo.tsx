import Link from "next/link";

const MARK = "M50.7 0.2L50.5 0.7L57.6 9.0L77.6 9.1L80.2 9.5L82.9 10.6L85.7 13.1L87.4 15.9L88.4 19.9L88.4 23.3L86.7 28.4L82.6 32.6L78.4 34.1L67.6 34.1L67.3 33.2L77.1 15.6L76.2 15.1L67.9 15.1L67.1 15.6L45.3 53.8L45.2 70.8L45.7 70.9L61.6 43.5L62.3 43.0L68.8 43.0L90.2 71.9L99.8 71.9L100.0 71.3L80.1 43.5L80.2 42.7L86.2 40.5L90.7 37.4L93.4 34.2L95.7 30.1L97.2 24.3L97.2 19.3L95.8 13.6L93.2 8.5L89.9 4.8L87.0 2.8L80.7 0.3ZM43.7 1.5L38.0 0.0L0.7 0.0L0.0 0.5L5.0 8.3L6.3 9.1L39.4 9.5L42.7 11.3L44.9 13.5L47.2 18.9L47.2 24.3L45.3 28.9L41.5 32.6L37.2 34.1L19.6 34.1L19.1 33.4L18.8 15.9L10.5 22.6L10.5 71.4L12.5 70.3L18.9 64.3L19.1 43.5L19.6 43.0L37.9 42.9L42.4 41.9L46.7 39.7L49.8 37.2L54.3 30.7L55.8 26.2L56.3 21.9L56.0 17.6L54.8 13.5L50.8 6.8L47.3 3.7Z";

export function Mark({ width = 34, className }: { width?: number; className?: string }) {
  return (
    <svg width={width} height={Math.round(width * 0.721)} viewBox="0 0 100 72.1" fill="currentColor" fillRule="evenodd" aria-hidden="true" className={className}>
      <path d={MARK} />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2.5 text-pen">
      <Mark />
      <span className="text-lg font-bold text-ink" dir="ltr">PR Agent</span>
    </Link>
  );
}
