/*
 * The app's icons: a few strokes each, drawn for it.
 */
import type { JSX } from "solid-js";

const icon = (body: () => JSX.Element) => (props: { size?: number }) => (
  <svg width={props.size ?? 24} height={props.size ?? 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {body()}
  </svg>
);

export const BackIcon = icon(() => <path d="M15 5l-7 7 7 7" />);
export const SearchIcon = icon(() => (
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </>
));
export const AccountIcon = icon(() => (
  <>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </>
));
export const InfoIcon = icon(() => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11.500v4.500M12 8v.01" />
  </>
));
export const NextIcon = icon(() => <path d="M9 5l7 7-7 7" />);
export const DownIcon = icon(() => <path d="M6 9.5l6 6 6-6" />);
export const PlusIcon = icon(() => <path d="M12 5v14M5 12h14" />);
export const CheckIcon = icon(() => <path d="M5 12.500l4.5 4.500L19 7.5" />);
export const CloseIcon = icon(() => <path d="M6 6l12 12M18 6L6 18" />);
export const MoreIcon = icon(() => (
  <>
    <circle cx="5.5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="18.5" cy="12" r="1" />
  </>
));
export const ListAddIcon = icon(() => <path d="M4 7h11M4 12h8M4 17h8M18 11v8M14 15h8" />);
export const ListAddedIcon = icon(() => <path d="M4 7h11M4 12h8M4 17h8M14 15.500l2.5 2.5 4.5-5" />);
export const CandlesIcon = icon(() => <path d="M8 3v3M8 15v4M6 6h4v9H6zM16 5v4M16 17v4M14 9h4v8h-4z" />);
export const TrashIcon = icon(() => <path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10 11v5M14 11v5" />);
