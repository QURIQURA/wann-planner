/**
 * Per-app settings for the connected workspace. This is the ONLY file under thoughts/ that may
 * differ between PILOT and WANN Planner — see docs/CONNECTED_WORKSPACE.md ("Shared files").
 */
export const LIBRARY = {
  /** Route that hosts the library in this app. */
  route: "/thoughts",
  /** Small label above the title. */
  osLabel: "WANN",
  homeLabel: "Planner",
  shellClass: "h-dvh flex flex-col",
} as const;
