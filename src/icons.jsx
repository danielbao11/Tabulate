import React from "react";
const paths = {
  plus: <path d="M12 5v14M5 12h14" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  up: <path d="M6 18 18 6M7 6h11v11" />,
  book: (
    <>
      <path d="M4 4h13a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2V4zM4 17h15M8 4v13" />
    </>
  ),
  diner: (
    <>
      <path d="M4 3v5c0 4 6 4 6 0V3M7 3v18m12 0V3c-4 1-5 8-4 10h4" />
    </>
  ),
  pizza: (
    <>
      <path d="M3 20 9 3c5 .2 9 3 12 7L3 20zM8 6c4 .4 7.5 2.4 10.1 5.5" />
      <circle cx="9" cy="12" r="1.15" />
      <circle cx="13.3" cy="11" r=".8" />
    </>
  ),
  market: (
    <>
      <path d="M3 10h18l-2 10H5L3 10ZM6 10l4-7m8 7-5-7M8 13l.5 4m3.5-4v4m4-4-.5 4" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  list: (
    <>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </>
  ),
  copy: (
    <>
      <path d="M9 8h11v13H9zM16 8V3H4v13h5" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M8 6V3h8v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
    </>
  ),
  save: (
    <>
      <path d="M3 3h14l4 4v14H3zM7 3v6h9V3M7 21v-8h10v8" />
    </>
  ),
  close: <path d="m6 6 12 12M6 18 18 6" />,
  receipt: (
    <>
      <path d="M5 3l2 1.5 2-1.5 3 1.5L15 3l2 1.5L19 3v18l-2-1.5-2 1.5-3-1.5L9 21l-2-1.5L5 21zM9 9h6m-6 4h6" />
    </>
  ),
  back: <path d="M20 12H4m6-6-6 6 6 6" />,
};
export function Icon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}
