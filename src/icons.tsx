import type { ReactNode } from "react";

// Central Icons by Iconists, round outlined, radius 2, stroke 1.5 (v1.2.94).
// Only the artwork used in this app is embedded. https://iconists.co/license
function icon(name: string, drawing: ReactNode) {
  function Icon({
    className,
    size = 24,
  }: {
    className?: string;
    size?: number;
  }) {
    return (
      <svg
        aria-hidden="true"
        data-icon={name}
        className={className}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        strokeWidth="1.5"
      >
        {drawing}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

export const AlignCenter = icon(
  "AlignmentCenter",
  <>
    <path
      d="M3.75 4.75H20.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.75 12H16.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.75 19.25H20.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const ArrowDown = icon(
  "ArrowDown",
  <>
    <path
      d="M18.25 14L12 20.25L5.75 14"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M12 19.5V3.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
  </>,
);

export const ArrowLeftRight = icon(
  "ArrowLeftRight",
  <>
    <path
      d="M7.24985 11.25L3.95696 7.95711C3.56643 7.56658 3.56643 6.93342 3.95696 6.54289L7.24985 3.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M16.75 20.75L20.0429 17.4571C20.4334 17.0666 20.4334 16.4334 20.0429 16.0429L16.75 12.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5 7.25H20.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.75 16.75H19.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const ArrowUp = icon(
  "ArrowUp",
  <>
    <path
      d="M12 20.25V4.5"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5.75 10L12 3.75L18.25 10"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const ArrowUpRight = icon(
  "ArrowUpRight",
  <path
    d="M18.25 15.25V5.75M18.25 5.75H8.75M18.25 5.75L6 18"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const AudioLines = icon(
  "VoiceSimple",
  <>
    <path
      d="M9.57812 3.75V20.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M4.75 9.75V14.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M14.4219 6.75V17.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M19.25 9.75V14.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
  </>,
);

export const Check = icon(
  "Checkmark2",
  <path
    d="M2.75 15.0938L9 20.25L21.25 3.75"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const ChevronDown = icon(
  "ChevronBottom",
  <path
    d="M20 9L13.4142 15.5858C12.6332 16.3668 11.3669 16.3668 10.5858 15.5858L4 9"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const ChevronRight = icon(
  "ChevronRight",
  <path
    d="M9 4L15.5858 10.5858C16.3668 11.3668 16.3668 12.6331 15.5858 13.4142L9 20"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const ChevronUp = icon(
  "ChevronTop",
  <path
    d="M4 14.9999L10.5858 8.41416C11.3668 7.63311 12.6331 7.63311 13.4142 8.41415L20 14.9999"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const Circle = icon(
  "FormCircle",
  <circle cx="12" cy="12" r="9.25" stroke="currentColor" />,
);

export const CircleHelp = icon(
  "QuestionmarkCircle",
  <>
    <circle cx="12" cy="12" r="9.25" stroke="currentColor" />
    <path
      d="M12 13.25C12 11.0682 14.2499 11.3344 14.25 9.3158C14.2501 6.64348 10.2339 6.6432 9.75 8.85662"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="16.5" r="1" fill="currentColor" />
  </>,
);

export const CircleMinus = icon(
  "CircleMinus",
  <path
    d="M16.2426 12.0005H7.75736M21.25 12C21.25 17.1086 17.1086 21.25 12 21.25C6.89137 21.25 2.75 17.1086 2.75 12C2.75 6.89137 6.89137 2.75 12 2.75C17.1086 2.75 21.25 6.89137 21.25 12Z"
    stroke="currentColor"
    strokeLinecap="round"
  />,
);

export const CirclePlus = icon(
  "CirclePlus",
  <path
    d="M16.2426 12.0005H7.75736M12 16.2431V7.75781M21.25 12C21.25 17.1086 17.1086 21.25 12 21.25C6.89137 21.25 2.75 17.1086 2.75 12C2.75 6.89137 6.89137 2.75 12 2.75C17.1086 2.75 21.25 6.89137 21.25 12Z"
    stroke="currentColor"
    strokeLinecap="round"
  />,
);

export const Clapperboard = icon(
  "Clapboard",
  <>
    <path
      d="M18.25 3.75H5.75C4.64543 3.75 3.75 4.64543 3.75 5.75V18.25C3.75 19.3546 4.64543 20.25 5.75 20.25H18.25C19.3546 20.25 20.25 19.3546 20.25 18.25V5.75C20.25 4.64543 19.3546 3.75 18.25 3.75Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
    <path d="M4 8.75H20" stroke="currentColor" />
    <path d="M8.25 8.75L10.25 3.75" stroke="currentColor" />
    <path d="M13.75 8.75L15.75 3.75" stroke="currentColor" />
  </>,
);

export const Clock = icon(
  "Clock3OClock",
  <>
    <path
      d="M12 6.75V12H16.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="9.25" stroke="currentColor" />
  </>,
);

export const Columns = icon(
  "LayoutColumn",
  <>
    <path
      d="M20.25 6.95V17.05C20.25 18.1701 20.25 18.7302 20.032 19.158C19.8403 19.5343 19.5343 19.8403 19.158 20.032C18.7302 20.25 18.1701 20.25 17.05 20.25H6.95C5.8299 20.25 5.26984 20.25 4.84202 20.032C4.46569 19.8403 4.15973 19.5343 3.96799 19.158C3.75 18.7302 3.75 18.1701 3.75 17.05V6.95C3.75 5.8299 3.75 5.26984 3.96799 4.84202C4.15973 4.46569 4.46569 4.15973 4.84202 3.96799C5.26984 3.75 5.8299 3.75 6.95 3.75H17.05C18.1701 3.75 18.7302 3.75 19.158 3.96799C19.5343 4.15973 19.8403 4.46569 20.032 4.84202C20.25 5.26984 20.25 5.8299 20.25 6.95Z"
      stroke="currentColor"
    />
    <path d="M12 3.75V20.25" stroke="currentColor" />
  </>,
);

export const Crop = icon(
  "Crop",
  <path
    d="M2.75 5.75H16.25C17.3546 5.75 18.25 6.64543 18.25 7.75V21.25M5.75 2.75V16.25C5.75 17.3546 6.64543 18.25 7.75 18.25H21.25"
    stroke="currentColor"
    strokeLinecap="round"
  />,
);

export const Download = icon(
  "ArrowInbox",
  <path
    d="M20.25 14.75V18.25C20.25 19.3546 19.3546 20.25 18.25 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V14.75M12 15V3.75M12 15L8.5 11.5M12 15L15.5 11.5"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const Ellipsis = icon(
  "DotGrid1x3Horizontal",
  <>
    <path
      d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z"
      fill="currentColor"
    />
    <path
      d="M20.25 13C20.8023 13 21.25 12.5523 21.25 12C21.25 11.4477 20.8023 11 20.25 11C19.6977 11 19.25 11.4477 19.25 12C19.25 12.5523 19.6977 13 20.25 13Z"
      fill="currentColor"
    />
    <path
      d="M3.75 13C4.30228 13 4.75 12.5523 4.75 12C4.75 11.4477 4.30228 11 3.75 11C3.19772 11 2.75 11.4477 2.75 12C2.75 12.5523 3.19772 13 3.75 13Z"
      fill="currentColor"
    />
    <path
      d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M20.25 13C20.8023 13 21.25 12.5523 21.25 12C21.25 11.4477 20.8023 11 20.25 11C19.6977 11 19.25 11.4477 19.25 12C19.25 12.5523 19.6977 13 20.25 13Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.75 13C4.30228 13 4.75 12.5523 4.75 12C4.75 11.4477 4.30228 11 3.75 11C3.19772 11 2.75 11.4477 2.75 12C2.75 12.5523 3.19772 13 3.75 13Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const ExternalLink = icon(
  "SquareArrowTopRight",
  <>
    <path
      d="M9.25 5.75H6.875C5.82559 5.75 5.30088 5.75 4.89489 5.94202C4.4766 6.13986 4.13986 6.4766 3.94202 6.89489C3.75 7.30088 3.75 7.82559 3.75 8.875V17.05C3.75 18.1701 3.75 18.7302 3.96799 19.158C4.15973 19.5343 4.46569 19.8403 4.84202 20.032C5.26984 20.25 5.8299 20.25 6.95 20.25H15.05C16.1701 20.25 16.7302 20.25 17.158 20.032C17.5343 19.8403 17.8403 19.5343 18.032 19.158C18.25 18.7302 18.25 18.1701 18.25 17.05V14"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M13.75 3.75H20.25M20.25 3.75V10.25M20.25 3.75L11 13"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const FileText = icon(
  "FileText",
  <>
    <path
      d="M11.9216 2.75H6.75C5.64543 2.75 4.75 3.64543 4.75 4.75V19.25C4.75 20.3546 5.64543 21.25 6.75 21.25H17.25C18.3546 21.25 19.25 20.3546 19.25 19.25V10.0784C19.25 9.54799 19.0393 9.03929 18.6642 8.66421L13.3358 3.33579C12.9607 2.96071 12.452 2.75 11.9216 2.75Z"
      stroke="currentColor"
      strokeLinecap="round"
    />
    <path
      d="M12.75 3.25V7.25C12.75 8.35457 13.6454 9.25 14.75 9.25H18.75"
      stroke="currentColor"
    />
    <path d="M8.75 13.25H12.25" stroke="currentColor" strokeLinecap="round" />
    <path d="M8.75 17.25H15.25" stroke="currentColor" strokeLinecap="round" />
  </>,
);

export const Film = icon(
  "VideoClip",
  <path
    d="M3.75 12H7.75M3.75 12V7.875M3.75 12V16.125M7.75 12H16.25M7.75 12V16.125M7.75 12V7.875M16.25 12H20.25M16.25 12V16.5833M16.25 12V7.875M20.25 12V7.875M20.25 12V16.5833M16.25 20.25H18.25C19.3546 20.25 20.25 19.3546 20.25 18.25V16.5833M16.25 20.25V16.5833M16.25 20.25H7.75M16.25 3.75H18.25C19.3546 3.75 20.25 4.64543 20.25 5.75V7.875M16.25 3.75V7.875M16.25 3.75H7.75M16.25 7.875H20.25M16.25 16.5833H20.25M7.75 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V16.125M7.75 20.25V16.125M7.75 3.75H5.75C4.64543 3.75 3.75 4.64543 3.75 5.75V7.875M7.75 3.75V7.875M3.75 7.875H7.75M3.75 16.125H7.75"
    stroke="currentColor"
    strokeLinecap="square"
    strokeLinejoin="round"
  />,
);

export const Grid = icon(
  "LayoutGrid2",
  <>
    <path
      d="M3.75 6.95C3.75 5.8299 3.75 5.26984 3.96799 4.84202C4.15973 4.46569 4.46569 4.15973 4.84202 3.96799C5.26984 3.75 5.8299 3.75 6.95 3.75H10.25V10.25H3.75V6.95Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M13.75 3.75H17.05C18.1701 3.75 18.7302 3.75 19.158 3.96799C19.5343 4.15973 19.8403 4.46569 20.032 4.84202C20.25 5.26984 20.25 5.8299 20.25 6.95V10.25H13.75V3.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.75 13.75H10.25V20.25H6.95C5.8299 20.25 5.26984 20.25 4.84202 20.032C4.46569 19.8403 4.15973 19.5343 3.96799 19.158C3.75 18.7302 3.75 18.1701 3.75 17.05V13.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M13.75 13.75H20.25V17.05C20.25 18.1701 20.25 18.7302 20.032 19.158C19.8403 19.5343 19.5343 19.8403 19.158 20.032C18.7302 20.25 18.1701 20.25 17.05 20.25H13.75V13.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const GripVertical = icon(
  "DotGrid2x3",
  <>
    <path
      d="M7.5 5.75C7.5 4.7835 8.2835 4 9.25 4C10.2165 4 11 4.7835 11 5.75C11 6.7165 10.2165 7.5 9.25 7.5C8.2835 7.5 7.5 6.7165 7.5 5.75Z"
      fill="currentColor"
    />
    <path
      d="M13 5.75C13 4.7835 13.7835 4 14.75 4C15.7165 4 16.5 4.7835 16.5 5.75C16.5 6.7165 15.7165 7.5 14.75 7.5C13.7835 7.5 13 6.7165 13 5.75Z"
      fill="currentColor"
    />
    <path
      d="M7.5 18.25C7.5 17.2835 8.2835 16.5 9.25 16.5C10.2165 16.5 11 17.2835 11 18.25C11 19.2165 10.2165 20 9.25 20C8.2835 20 7.5 19.2165 7.5 18.25Z"
      fill="currentColor"
    />
    <path
      d="M13 18.25C13 17.2835 13.7835 16.5 14.75 16.5C15.7165 16.5 16.5 17.2835 16.5 18.25C16.5 19.2165 15.7165 20 14.75 20C13.7835 20 13 19.2165 13 18.25Z"
      fill="currentColor"
    />
    <path
      d="M7.5 11.9C7.5 10.9335 8.2835 10.15 9.25 10.15C10.2165 10.15 11 10.9335 11 11.9V12C11 12.9665 10.2165 13.75 9.25 13.75C8.2835 13.75 7.5 12.9665 7.5 12V11.9Z"
      fill="currentColor"
    />
    <path
      d="M13 11.9C13 10.9335 13.7835 10.15 14.75 10.15C15.7165 10.15 16.5 10.9335 16.5 11.9V12C16.5 12.9665 15.7165 13.75 14.75 13.75C13.7835 13.75 13 12.9665 13 12V11.9Z"
      fill="currentColor"
    />
  </>,
);

export const History = icon(
  "History",
  <>
    <path
      d="M12 7.75V12L15.5 15.5"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M2.75 4.75V8.75H6.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.25 15.0833C4.52169 18.676 7.95303 21.25 11.9864 21.25C17.1026 21.25 21.25 17.1086 21.25 12C21.25 6.89137 17.1026 2.75 11.9864 2.75C8.14808 2.75 4.85497 5.08106 3.44947 8.40278"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Image = icon(
  "Images3",
  <path
    d="M3.23598 15.4538C2.93435 15.7377 2.91996 16.2124 3.20385 16.514C3.48774 16.8157 3.96239 16.83 4.26402 16.5462L3.23598 15.4538ZM7.29353 12.6649L7.80756 13.2111H7.80756L7.29353 12.6649ZM8.686 12.686L8.15567 13.2163L8.686 12.686ZM12 16L11.4697 16.5303C11.6103 16.671 11.8011 16.75 12 16.75C12.1989 16.75 12.3897 16.671 12.5303 16.5303L12 16ZM13.2929 14.7071L12.7626 14.1768L12.7626 14.1768L13.2929 14.7071ZM14.7071 14.7071L14.1768 15.2374H14.1768L14.7071 14.7071ZM18.9697 20.0303C19.2626 20.3232 19.7374 20.3232 20.0303 20.0303C20.3232 19.7374 20.3232 19.2626 20.0303 18.9697L18.9697 20.0303ZM5.75 4.5H18.25V3H5.75V4.5ZM19.5 5.75V18.25H21V5.75H19.5ZM18.25 19.5H5.75V21H18.25V19.5ZM4.5 18.25V5.75H3V18.25H4.5ZM5.75 19.5C5.05964 19.5 4.5 18.9404 4.5 18.25H3C3 19.7688 4.23122 21 5.75 21V19.5ZM19.5 18.25C19.5 18.9404 18.9404 19.5 18.25 19.5V21C19.7688 21 21 19.7688 21 18.25H19.5ZM18.25 4.5C18.9404 4.5 19.5 5.05964 19.5 5.75H21C21 4.23122 19.7688 3 18.25 3V4.5ZM5.75 3C4.23122 3 3 4.23122 3 5.75H4.5C4.5 5.05964 5.05964 4.5 5.75 4.5V3ZM4.26402 16.5462L7.80756 13.2111L6.77951 12.1188L3.23598 15.4538L4.26402 16.5462ZM8.15567 13.2163L11.4697 16.5303L12.5303 15.4697L9.21633 12.1557L8.15567 13.2163ZM12.5303 16.5303L13.8232 15.2374L12.7626 14.1768L11.4697 15.4697L12.5303 16.5303ZM14.1768 15.2374L18.9697 20.0303L20.0303 18.9697L15.2374 14.1768L14.1768 15.2374ZM13.8232 15.2374C13.9209 15.1398 14.0791 15.1398 14.1768 15.2374L15.2374 14.1768C14.554 13.4934 13.446 13.4934 12.7626 14.1768L13.8232 15.2374ZM7.80756 13.2111C7.90595 13.1185 8.06013 13.1208 8.15567 13.2163L9.21633 12.1557C8.54751 11.4868 7.46828 11.4705 6.77951 12.1188L7.80756 13.2111ZM15 9C15 9.41421 14.6642 9.75 14.25 9.75V11.25C15.4926 11.25 16.5 10.2426 16.5 9H15ZM14.25 9.75C13.8358 9.75 13.5 9.41421 13.5 9H12C12 10.2426 13.0074 11.25 14.25 11.25V9.75ZM13.5 9C13.5 8.58579 13.8358 8.25 14.25 8.25V6.75C13.0074 6.75 12 7.75736 12 9H13.5ZM14.25 8.25C14.6642 8.25 15 8.58579 15 9H16.5C16.5 7.75736 15.4926 6.75 14.25 6.75V8.25Z"
    fill="currentColor"
  />,
);

export const ImagePlus = icon(
  "AddImage",
  <>
    <path
      d="M11.25 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V5.75C3.75 4.64543 4.64543 3.75 5.75 3.75H18.25C19.3546 3.75 20.25 4.64543 20.25 5.75V11.25"
      stroke="currentColor"
      strokeLinecap="round"
    />
    <path
      d="M3.75 16.25L6.58579 13.4142C7.36683 12.6332 8.63317 12.6332 9.41421 13.4142L12 16"
      stroke="currentColor"
      strokeLinecap="round"
    />
    <path
      d="M14.5 11.5C15.6046 11.5 16.5 10.6046 16.5 9.5C16.5 8.39543 15.6046 7.5 14.5 7.5C13.3954 7.5 12.5 8.39543 12.5 9.5C12.5 10.6046 13.3954 11.5 14.5 11.5Z"
      stroke="currentColor"
    />
    <path d="M15.75 18.5H21.25" stroke="currentColor" strokeLinecap="round" />
    <path d="M18.5 15.75V21.25" stroke="currentColor" strokeLinecap="round" />
  </>,
);

export const Layers = icon(
  "LayersThree",
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12.0888 4.58907C12.0309 4.56667 11.9666 4.56667 11.9086 4.58907L3.68334 7.76702C3.47014 7.8494 3.47014 8.15105 3.68334 8.23342L11.9086 11.4114C11.9666 11.4338 12.0309 11.4338 12.0888 11.4114L20.3141 8.23342C20.5273 8.15105 20.5273 7.8494 20.3141 7.76702L12.0888 4.58907ZM11.368 3.18987C11.7739 3.03306 12.2236 3.03306 12.6294 3.18987L20.8547 6.36783C22.3471 6.94443 22.3471 9.05601 20.8547 9.63262L12.6294 12.8106C12.2236 12.9674 11.7739 12.9674 11.368 12.8106L3.14274 9.63262C1.65034 9.05601 1.65034 6.94444 3.14274 6.36783L11.368 3.18987Z"
      fill="currentColor"
    />
    <path
      d="M20.8547 13.6326L12.6294 16.8106C12.2236 16.9674 11.7739 16.9674 11.368 16.8106L3.14274 13.6326C2.25338 13.289 1.89401 12.4003 2.06464 11.6161L11.8664 15.4032C11.9039 15.4176 11.9431 15.4258 11.9826 15.4277C11.9916 15.4282 12.0007 15.4283 12.0097 15.4279C12.0517 15.4268 12.0936 15.4186 12.1335 15.4032L21.933 11.617C22.1032 12.4009 21.7438 13.2891 20.8547 13.6326Z"
      fill="currentColor"
    />
    <path
      d="M20.8554 17.6326L12.6301 20.8105C12.2243 20.9673 11.7746 20.9673 11.3687 20.8105L3.14343 17.6326C2.25407 17.2889 1.8947 16.4002 2.06533 15.6161L11.8671 19.4031C11.9046 19.4176 11.9438 19.4258 11.9833 19.4276C11.9923 19.4282 12.0014 19.4283 12.0104 19.4279C12.0524 19.4268 12.0943 19.4185 12.1342 19.4031L21.9337 15.6169C22.1039 16.4009 21.7445 17.2891 20.8554 17.6326Z"
      fill="currentColor"
    />
  </>,
);

export const Link = icon(
  "ChainLink4",
  <>
    <path
      d="M10 19.0004L9.82843 19.1719C8.26634 20.734 5.73368 20.734 4.17158 19.1719L3.82843 18.8288C2.26634 17.2667 2.26633 14.734 3.82843 13.1719L7.17158 9.8288C8.73368 8.2667 11.2663 8.2667 12.8284 9.8288L13.1716 10.1719C13.8252 10.8256 14.2053 11.6491 14.312 12.5004"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.68799 12.5004C9.79463 13.3516 10.1748 14.1752 10.8284 14.8288L11.1715 15.1719C12.7336 16.734 15.2663 16.734 16.8284 15.1719L20.1715 11.8288C21.7336 10.2667 21.7336 7.73404 20.1715 6.17194L19.8284 5.8288C18.2663 4.2667 15.7336 4.2667 14.1715 5.8288L14 6.00037"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const List = icon(
  "ListBullets",
  <>
    <path d="M8.75 6L20.25 6" stroke="currentColor" strokeLinecap="round" />
    <circle cx="4.2" cy="5.9998" r="1.2" fill="currentColor" />
    <path d="M8.75 12L20.25 12" stroke="currentColor" strokeLinecap="round" />
    <circle cx="4.2" cy="11.9998" r="1.2" fill="currentColor" />
    <path d="M8.75 18L20.25 18" stroke="currentColor" strokeLinecap="round" />
    <circle cx="4.2" cy="17.9998" r="1.2" fill="currentColor" />
  </>,
);

export const ListFilter = icon(
  "Filter2",
  <>
    <path d="M2.75 4.75H21.25" stroke="currentColor" strokeLinecap="round" />
    <path d="M8.75 19.25H15.25" stroke="currentColor" strokeLinecap="round" />
    <path d="M5.75 12H18.25" stroke="currentColor" strokeLinecap="round" />
  </>,
);

export const LockKeyhole = icon(
  "Lock",
  <>
    <path
      d="M4.75 11.75C4.75 10.6454 5.64543 9.75 6.75 9.75H17.25C18.3546 9.75 19.25 10.6454 19.25 11.75V19.25C19.25 20.3546 18.3546 21.25 17.25 21.25H6.75C5.64543 21.25 4.75 20.3546 4.75 19.25V11.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M16.25 9.75V7.25C16.25 4.90279 14.3472 3 12 3C9.65279 3 7.75 4.90279 7.75 7.25V9.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M12 14V17"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Messages = icon(
  "ChatBubbles",
  <>
    <path
      d="M15.5 21.25C12.3244 21.25 9.75 18.8995 9.75 16C9.75 13.1005 12.3244 10.75 15.5 10.75C18.6756 10.75 21.25 13.1005 21.25 16C21.25 16.8655 21.0206 17.6821 20.6144 18.4018C20.3182 18.9264 20.1287 19.5306 20.3105 20.105C20.3994 20.3859 20.501 20.6641 20.6111 20.9412C20.0861 20.9099 19.5813 20.8467 19.0901 20.7502C18.5969 20.6535 18.0862 20.7133 17.6135 20.884C16.9592 21.1202 16.2462 21.25 15.5 21.25Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.25161 15.7481C7.21959 15.7359 7.18768 15.7235 7.15589 15.7108C6.68047 15.5219 6.15944 15.4613 5.65929 15.5689C4.98147 15.7147 4.284 15.8087 3.55556 15.8529C3.72946 15.4065 3.88674 14.9579 4.01651 14.5031C4.17927 13.9326 4.00163 13.3369 3.69255 12.8306C3.09262 11.8478 2.75 10.7112 2.75 9.5C2.75 5.77208 5.99594 2.75 10 2.75C13.5468 2.75 16.4987 5.12118 17.1267 8.25375"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Mic = icon(
  "Microphone",
  <>
    <path
      d="M16.25 7V11.5C16.25 13.8472 14.3472 15.75 12 15.75C9.65279 15.75 7.75 13.8472 7.75 11.5V7C7.75 4.65279 9.65279 2.75 12 2.75C14.3472 2.75 16.25 4.65279 16.25 7Z"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M12.0009 19C15.0764 19 17.7195 17.1489 18.8769 14.5M12.0009 19C8.92546 19 6.28233 17.1489 5.125 14.5M12.0009 19V21.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
  </>,
);

export const MicOff = icon(
  "MicrophoneOff",
  <path
    d="M16.25 11.5V7C16.25 4.65279 14.3472 2.75 12 2.75C10.6334 2.75 9.41741 3.39504 8.63994 4.39727M3 3L7.75 7.75M7.75 7.75V11.5C7.75 13.8472 9.65279 15.75 12 15.75C13.0463 15.75 14.0043 15.3719 14.7449 14.7449M7.75 7.75L14.7449 14.7449M14.7449 14.7449L17.0474 17.0474M21 21L17.0474 17.0474M12 19C8.92453 19 6.2814 17.1489 5.12407 14.5M12 19V21.25M12 19C13.9439 19 15.715 18.2605 17.0474 17.0474"
    strokeLinecap="round"
    strokeLinejoin="round"
    stroke="currentColor"
  />,
);

export const Minus = icon(
  "MinusLarge",
  <path d="M3.75 12H20.25" stroke="currentColor" strokeLinecap="round" />,
);

export const MusicNote = icon(
  "MusicalNote",
  <>
    <path
      d="M11.9732 17.7064C12.2728 18.8944 11.1332 20.1982 9.4279 20.6186C7.72261 21.039 6.09736 20.4168 5.7978 19.2288C5.49824 18.0409 6.63781 16.737 8.34311 16.3166C10.0484 15.8962 11.6737 16.5185 11.9732 17.7064Z"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M12.0234 18.1306V9.40748M12.0234 9.40748V5.32228C12.0234 4.86242 12.3371 4.46185 12.7835 4.3515L17.0109 3.30651C17.6414 3.15065 18.2509 3.62781 18.2509 4.27729V7.08521C18.2509 7.54506 17.9373 7.94563 17.4909 8.05598L12.0234 9.40748Z"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
  </>,
);

export const PanelLeft = icon(
  "SidebarSimpleLeftSquare",
  <>
    <path
      d="M3.75 5.75C3.75 4.64543 4.64543 3.75 5.75 3.75H18.25C19.3546 3.75 20.25 4.64543 20.25 5.75V18.25C20.25 19.3546 19.3546 20.25 18.25 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V5.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M8.75 4V12V20"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const PanelRight = icon(
  "SidebarSimpleRightSquare",
  <>
    <path
      d="M15.25 4V20"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.75 5.75C3.75 4.64543 4.64543 3.75 5.75 3.75H18.25C19.3546 3.75 20.25 4.64543 20.25 5.75V18.25C20.25 19.3546 19.3546 20.25 18.25 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V5.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Pause = icon(
  "Pause",
  <>
    <path
      d="M4.75 5.75C4.75 4.64543 5.64543 3.75 6.75 3.75H7.25C8.35457 3.75 9.25 4.64543 9.25 5.75V18.25C9.25 19.3546 8.35457 20.25 7.25 20.25H6.75C5.64543 20.25 4.75 19.3546 4.75 18.25V5.75Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
    <path
      d="M14.75 5.75C14.75 4.64543 15.6454 3.75 16.75 3.75H17.25C18.3546 3.75 19.25 4.64543 19.25 5.75V18.25C19.25 19.3546 18.3546 20.25 17.25 20.25H16.75C15.6454 20.25 14.75 19.3546 14.75 18.25V5.75Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
  </>,
);

export const Pencil = icon(
  "Pencil2",
  <>
    <path
      d="M15.0294 3.82353L4.73262 14.1203C4.43786 14.4151 4.24257 14.7946 4.17404 15.2057L3.25 20.75L8.79426 19.826C9.20544 19.7574 9.58492 19.5621 9.87968 19.2674L20.1765 8.97059C21.5978 7.54927 21.5978 5.24485 20.1765 3.82353C18.7552 2.40221 16.4507 2.40221 15.0294 3.82353Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M14 5L19 10" stroke="currentColor" />
  </>,
);

export const Phone = icon(
  "Call",
  <path
    d="M9.91699 6.86777L9.42226 5.18567C9.17191 4.3345 8.39074 3.75 7.50352 3.75H7.00236H5.72195C4.62914 3.75 3.72593 4.63017 3.84161 5.71684C4.08189 7.97389 4.79191 10.1738 5.93438 12.143C7.35756 14.596 9.40402 16.6424 11.857 18.0656C13.8365 19.2141 16.0078 19.8922 18.2539 20.1409C19.3518 20.2625 20.25 19.3546 20.25 18.25V16.4965C20.25 15.6093 19.6655 14.8281 18.8143 14.5777L17.1322 14.083C16.4366 13.8784 15.6849 14.0783 15.1827 14.6014C14.5934 15.2152 13.6645 15.3863 12.95 14.9242C11.4005 13.9222 10.0778 12.5995 9.07581 11.05C8.61373 10.3355 8.78479 9.40661 9.39863 8.81732C9.92173 8.31514 10.1216 7.56343 9.91699 6.86777Z"
    stroke="currentColor"
    strokeLinejoin="round"
  />,
);

export const PhoneOff = icon(
  "CallCancel",
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M10.8242 12.1151C10.4161 11.654 10.0422 11.1618 9.70649 10.6427C9.46639 10.2715 9.52689 9.73471 9.91892 9.35836C10.644 8.66231 10.921 7.62038 10.6374 6.65615L10.1427 4.97404C9.79845 3.80369 8.72434 3 7.50442 3H5.72284C4.24801 3 2.92738 4.20552 3.09672 5.79624C3.34796 8.15623 4.09035 10.4576 5.28656 12.5194C5.90448 13.5844 6.63466 14.5761 7.46096 15.4784L3.21967 19.7197C2.92678 20.0126 2.92678 20.4874 3.21967 20.7803C3.51256 21.0732 3.98744 21.0732 4.28033 20.7803L20.7803 4.28033C21.0732 3.98744 21.0732 3.51256 20.7803 3.21967C20.4874 2.92678 20.0126 2.92678 19.7197 3.21967L10.8242 12.1151ZM8.52274 14.4166C7.78731 13.6067 7.13641 12.7188 6.584 11.7666C5.49525 9.89004 4.81761 7.79155 4.58829 5.63745C4.52627 5.05482 5.01206 4.5 5.72284 4.5H7.50442C8.05893 4.5 8.54716 4.86531 8.70363 5.39729L9.19836 7.07939C9.32398 7.50648 9.20127 7.96798 8.88013 8.27628C8.04447 9.0785 7.76286 10.3995 8.44692 11.4573C8.84021 12.0654 9.2802 12.6405 9.76181 13.1775L8.52274 14.4166Z"
      fill="currentColor"
    />
    <path
      d="M12.2343 17.4169C11.7185 17.1177 11.2216 16.7895 10.7457 16.4347L9.67479 17.5056C10.2492 17.9454 10.8526 18.3494 11.4815 18.7143C13.5573 19.9187 15.8298 20.627 18.1723 20.8864C19.7705 21.0633 21.0009 19.743 21.0009 18.25V16.4965C21.0009 15.2766 20.1972 14.2024 19.0269 13.8582L17.3448 13.3635C16.3805 13.0799 15.3386 13.3569 14.6425 14.082C14.2662 14.474 13.7294 14.5345 13.3582 14.2944C13.2628 14.2327 13.1683 14.1698 13.0748 14.1055L11.998 15.1823C12.1767 15.3104 12.3587 15.4344 12.5436 15.554C13.6014 16.238 14.9224 15.9564 15.7246 15.1208C16.0329 14.7996 16.4944 14.6769 16.9215 14.8025L18.6036 15.2973C19.1356 15.4537 19.5009 15.942 19.5009 16.4965V18.25C19.5009 18.9662 18.9349 19.4616 18.3374 19.3955C16.1875 19.1574 14.1175 18.5095 12.2343 17.4169Z"
      fill="currentColor"
    />
  </>,
);

export const Play = icon(
  "Play",
  <path
    d="M20.155 10.3209L8.8365 2.99715C7.50578 2.13609 5.75 3.09128 5.75 4.67629V19.3237C5.75 20.9087 7.50577 21.8639 8.8365 21.0029L20.155 13.6791C21.373 12.891 21.373 11.109 20.155 10.3209Z"
    stroke="currentColor"
    strokeLinejoin="round"
  />,
);

export const Plus = icon(
  "PlusLarge",
  <path
    d="M12 3.75V12M12 12V20.25M12 12H3.75M12 12H20.25"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const Redo = icon(
  "ArrowRedoDown",
  <g transform="translate(0 24) scale(1 -1)">
    <path
      d="M17.75 19L21.0429 15.7071C21.4334 15.3166 21.4334 14.6834 21.0429 14.2929L17.75 11"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M20 15L6.75 15C4.54086 15 2.75 13.2091 2.75 11L2.75 9.75C2.75 7.54086 4.54086 5.75 6.75 5.75L12.25 5.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>,
);

export const Reset = icon(
  "ArrowRotateCounterClockwise",
  <>
    <path
      d="M5.4998 7.00891C7.32073 4.95438 9.20364 3.75 12.0208 3.75C16.5771 3.75 20.2708 7.44365 20.2708 12C20.2708 16.5563 16.5771 20.25 12.0208 20.25C8.42869 20.25 5.37278 17.9543 4.24023 14.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4.75 4V7.25C4.75 7.66421 5.08579 8 5.5 8H8.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Scissors = icon(
  "Scissors2",
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M6 3C3.79086 3 2 4.79086 2 7C2 9.20914 3.79086 11 6 11C7.11278 11 8.11943 10.5456 8.84453 9.81224L11.8831 12L8.84453 14.1878C8.11943 13.4544 7.11278 13 6 13C3.79086 13 2 14.7909 2 17C2 19.2091 3.79086 21 6 21C8.20914 21 10 19.2091 10 17C10 16.444 9.88657 15.9145 9.68159 15.4334L22.5469 6.17042L22.0675 5.94277C21.409 5.63006 20.6325 5.70039 20.041 6.12633L13.1667 11.0758L9.68159 8.56657C9.88657 8.08546 10 7.55598 10 7C10 4.79086 8.20914 3 6 3ZM3.5 7C3.5 5.61929 4.61929 4.5 6 4.5C7.38071 4.5 8.5 5.61929 8.5 7C8.5 8.38071 7.38071 9.5 6 9.5C4.61929 9.5 3.5 8.38071 3.5 7ZM3.5 17C3.5 15.6193 4.61929 14.5 6 14.5C7.38071 14.5 8.5 15.6193 8.5 17C8.5 18.3807 7.38071 19.5 6 19.5C4.61929 19.5 3.5 18.3807 3.5 17Z"
      fill="currentColor"
    />
    <path
      d="M22.0675 18.0572C21.409 18.3699 20.6325 18.2996 20.041 17.8737L14.4502 13.8483L15.7338 12.9242L22.5469 17.8296L22.0675 18.0572Z"
      fill="currentColor"
    />
  </>,
);

export const Search = icon(
  "MagnifyingGlass",
  <path
    d="M20.25 20.25L16.1265 16.1265M16.1265 16.1265C17.4385 14.8145 18.25 13.002 18.25 11C18.25 6.99594 15.0041 3.75 11 3.75C6.99594 3.75 3.75 6.99594 3.75 11C3.75 15.0041 6.99594 18.25 11 18.25C13.002 18.25 14.8145 17.4385 16.1265 16.1265Z"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const Sliders = icon(
  "SettingsSliderHor",
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M9 20C10.7956 20 12.25 18.5456 12.25 16.75C12.25 14.9544 10.7956 13.5 9 13.5C7.20438 13.5 5.75 14.9544 5.75 16.75C5.75 18.5456 7.20438 20 9 20Z"
      stroke="currentColor"
      strokeLinecap="square"
    />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M15 10.5C16.7956 10.5 18.25 9.04562 18.25 7.25C18.25 5.45438 16.7956 4 15 4C13.2044 4 11.75 5.45438 11.75 7.25C11.75 9.04562 13.2044 10.5 15 10.5Z"
      stroke="currentColor"
      strokeLinecap="square"
    />
    <path d="M11.5 7.25H3.75" stroke="currentColor" strokeLinecap="square" />
    <path d="M5.5 16.75H3.75" stroke="currentColor" strokeLinecap="square" />
    <path d="M20.25 7.25H18.5" stroke="currentColor" strokeLinecap="square" />
    <path d="M20.25 16.75H12.5" stroke="currentColor" strokeLinecap="square" />
  </>,
);

export const Sparkles = icon(
  "SparklesTwo",
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M22.25 15C17.2153 15 15 17.2153 15 22.25C15 17.2153 12.7847 15 7.75 15C12.7847 15 15 12.7847 15 7.75C15 12.7847 17.2153 15 22.25 15Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M11.25 6.5C7.95139 6.5 6.5 7.95139 6.5 11.25C6.5 7.95139 5.04861 6.5 1.75 6.5C5.04861 6.5 6.5 5.04861 6.5 1.75C6.5 5.04861 7.95139 6.5 11.25 6.5Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
  </>,
);

export const Spinner = icon(
  "LoadingCircle",
  <>
    <path
      d="M21.25 12C21.25 17.1086 17.1086 21.25 12 21.25C6.89137 21.25 2.75 17.1086 2.75 12C2.75 6.89137 6.89137 2.75 12 2.75C17.1086 2.75 21.25 6.89137 21.25 12Z"
      stroke="currentColor"
      strokeOpacity="0.3"
    />
    <path
      d="M21.25 12C21.25 17.1086 17.1086 21.25 12 21.25"
      stroke="currentColor"
      strokeLinecap="round"
    />
  </>,
);

export const Square = icon(
  "FormSquare",
  <path
    d="M18.25 3.75H5.75C4.64543 3.75 3.75 4.64543 3.75 5.75V18.25C3.75 19.3546 4.64543 20.25 5.75 20.25H18.25C19.3546 20.25 20.25 19.3546 20.25 18.25V5.75C20.25 4.64543 19.3546 3.75 18.25 3.75Z"
    stroke="currentColor"
    strokeLinejoin="round"
  />,
);

export const StickyNote = icon(
  "Note1",
  <>
    <path
      d="M3.75 5.75C3.75 4.64543 4.64543 3.75 5.75 3.75H18.25C19.3546 3.75 20.25 4.64543 20.25 5.75V15.1716C20.25 15.1978 20.2495 15.2239 20.2485 15.25C20.2288 15.7519 20.0208 16.2292 19.6642 16.5858L16.5858 19.6642C16.2292 20.0208 15.7519 20.2288 15.25 20.2485C15.2239 20.2495 15.1978 20.25 15.1716 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V5.75Z"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M20.2485 15.25H17.25C16.1454 15.25 15.25 16.1454 15.25 17.25V20.2485"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Stop = icon(
  "Stop",
  <path
    d="M20.25 17.05V6.95C20.25 5.8299 20.25 5.26984 20.032 4.84202C19.8403 4.46569 19.5343 4.15973 19.158 3.96799C18.7302 3.75 18.1701 3.75 17.05 3.75H6.95C5.8299 3.75 5.26984 3.75 4.84202 3.96799C4.46569 4.15973 4.15973 4.46569 3.96799 4.84202C3.75 5.26984 3.75 5.8299 3.75 6.95V17.05C3.75 18.1701 3.75 18.7302 3.96799 19.158C4.15973 19.5343 4.46569 19.8403 4.84202 20.032C5.26984 20.25 5.8299 20.25 6.95 20.25H17.05C18.1701 20.25 18.7302 20.25 19.158 20.032C19.5343 19.8403 19.8403 19.5343 20.032 19.158C20.25 18.7302 20.25 18.1701 20.25 17.05Z"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const Tag = icon(
  "Tag",
  <>
    <path
      d="M2.75 11.1616V4.75C2.75 3.64543 3.64543 2.75 4.75 2.75H11.1616C11.692 2.75 12.2007 2.96071 12.5758 3.33579L20.5858 11.3458C21.3668 12.1268 21.3668 13.3932 20.5858 14.1742L14.1742 20.5858C13.3932 21.3668 12.1268 21.3668 11.3458 20.5858L3.33579 12.5758C2.96071 12.2007 2.75 11.692 2.75 11.1616Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
    <path
      d="M8.25 7.5C8.25 7.91421 7.91421 8.25 7.5 8.25C7.08579 8.25 6.75 7.91421 6.75 7.5C6.75 7.08579 7.08579 6.75 7.5 6.75C7.91421 6.75 8.25 7.08579 8.25 7.5Z"
      stroke="currentColor"
      strokeLinejoin="round"
    />
  </>,
);

export const TriangleAlert = icon(
  "ExclamationTriangle",
  <>
    <path
      d="M12 8.75V12.75M12 15.5V15.49M12.25 15.5C12.25 15.6381 12.1381 15.75 12 15.75C11.8619 15.75 11.75 15.6381 11.75 15.5C11.75 15.3619 11.8619 15.25 12 15.25C12.1381 15.25 12.25 15.3619 12.25 15.5Z"
      stroke="currentColor"
      strokeLinecap="round"
    />
    <path
      d="M2.79693 16.2276L10.2809 3.64094C11.0561 2.33714 12.9438 2.33714 13.719 3.64093L21.203 16.2276C21.9957 17.5608 21.035 19.2498 19.484 19.2498H4.516C2.96497 19.2498 2.00424 17.5608 2.79693 16.2276Z"
      stroke="currentColor"
      strokeLinecap="square"
    />
  </>,
);

export const Type = icon(
  "Text1",
  <>
    <path
      d="M3.75 6.25V3.75H12H20.25V6.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M12 20.25V3.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.75 20.25H12H14.25"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Unavailable = icon(
  "CirclePlaceholderOff",
  <>
    <path
      d="M7.93225 3.69009C9.15986 3.08804 10.5404 2.75 12 2.75C17.1086 2.75 21.25 6.89137 21.25 12C21.25 13.4595 20.9119 14.8401 20.3099 16.0677"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M3.5 3.5L20.5 20.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
    <path
      d="M5.14739 5.78711C3.6577 7.42908 2.75 9.60876 2.75 12.0004C2.75 17.1091 6.89137 21.2504 12 21.2504C14.3744 21.2504 16.5399 20.3558 18.1777 18.8852"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke="currentColor"
    />
  </>,
);

export const Undo = icon(
  "ArrowUndoUp",
  <>
    <path
      d="M6.49985 5L3.20696 8.29289C2.81643 8.68342 2.81643 9.31658 3.20696 9.70711L6.49985 13"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4 9H17.25C19.4591 9 21.25 10.7909 21.25 13V14.25C21.25 16.4591 19.4591 18.25 17.25 18.25H11.75"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>,
);

export const Upload = icon(
  "ArrowOutOfBox",
  <path
    d="M12 3.75V15M12 3.75L16.5 8.25M12 3.75L7.5 8.25M20.25 14.75V18.25C20.25 19.3546 19.3546 20.25 18.25 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V14.75"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
  />,
);

export const X = icon(
  "CrossMedium",
  <path
    d="M6.25 6.25L17.75 17.75M17.75 6.25L6.25 17.75"
    stroke="currentColor"
    strokeLinecap="round"
  />,
);
