import type { SVGProps } from "react";

/** The app's own icons: 24px grid, square pen strokes, a yellow fill where the carbon copy shows through. */
type P = SVGProps<SVGSVGElement> & { size?: number };
const make = (draw: React.ReactNode) =>
  function Icon({ size = 20, ...p }: P) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true" {...p}>
        {draw}
      </svg>
    );
  };
const Y = "var(--color-carbon)";

export const PadIcon = make(<><path d="M5 5h14v16H5z" fill={Y} /><path d="M8 2v5M12 2v5M16 2v5M8 12h8M8 16h5" /></>);
export const ChatIcon = make(<><path d="M3 4h18v12h-9l-5 5v-5H3z" fill={Y} /><path d="M7 9h10M7 12h6" strokeWidth="1.6" /></>);
export const TagIcon = make(<><path d="M12 3h9v9l-9 9-9-9z" fill={Y} /><path d="M16.5 7.5h.01" strokeWidth="3" /></>);
export const LinkIcon = make(<><path d="M10 7H3v10h7M14 7h7v10h-7" /><path d="M8 12h8" /></>);
export const DialIcon = make(<><path d="M4 7h16M4 17h16" /><path d="M7 4h4v6H7z" fill={Y} /><path d="M13 14h4v6h-4z" fill={Y} /></>);
export const SearchIcon = make(<><circle cx="10" cy="10" r="6" /><path d="M15 15l6 6" /></>);
export const PlusIcon = make(<path d="M12 4v16M4 12h16" />);
export const PenIcon = make(<><path d="M4 20l1-5L16 4l4 4L9 19z" fill={Y} /><path d="M13 7l4 4" /></>);
export const BinIcon = make(<><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15" /><path d="M10 11v5M14 11v5" /></>);
export const CrossIcon = make(<path d="M5 5l14 14M19 5L5 19" />);
export const CheckIcon = make(<path d="M4 13l5 5L20 6" />);
export const SendIcon = make(<path d="M21 4L3 11l7 2.5L13 21z" fill={Y} />);
export const CopyIcon = make(<><path d="M8 8h12v13H8z" fill={Y} /><path d="M16 8V3H4v13h4" /></>);
export const RetryIcon = make(<><path d="M20 12a8 8 0 1 1-3-6.2" /><path d="M20 3v5h-5" /></>);
export const MenuIcon = make(<path d="M4 6h16M4 12h16M4 18h10" />);
export const DoorIcon = make(<><path d="M10 3H4v18h6" /><path d="M9 12h12M17 8l4 4-4 4" /></>);
export const PersonIcon = make(<><circle cx="12" cy="8" r="4" fill={Y} /><path d="M4 21c0-5 3-7 8-7s8 2 8 7" /></>);
export const RobotIcon = make(<><path d="M4 8h16v11H4z" fill={Y} /><path d="M12 8V3M9 13h.01M15 13h.01" /></>);
export const ClockIcon = make(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
