export const sections = [
  {
    slug: "live-poker",
    label: "Live Poker",
    description: "Log completed live hands.",
    empty: "No live session",
  },
  {
    slug: "sessions",
    label: "Sessions",
    description: "Review completed cash and tournament sessions.",
    empty: "No sessions recorded",
  },
  {
    slug: "hand-history",
    label: "Hand History",
    description: "Find and review completed hands in your study library.",
    empty: "No hands in your library",
  },
  {
    slug: "players",
    label: "Players",
    description: "Browse players from your recorded hands.",
    empty: "No players in your library",
  },
  {
    slug: "statistics",
    label: "My Statistics",
    description: "Explore performance by position, game type, and opportunity.",
    empty: "No statistics available",
  },
  {
    slug: "reports",
    label: "Advanced Reports",
    description: "Keep recurring reviews and report filters in one place.",
    empty: "No saved reports",
  },
  {
    slug: "hand-replayer",
    label: "Review Queue",
    description: "Step through the actions in a completed hand.",
    empty: "No hand selected",
  },
  {
    slug: "calculators",
    label: "Calculators",
    description: "Study equity, pot odds, and tournament prize equity.",
    empty: "Hold’em equity calculator",
  },
  {
    slug: "leak-analysis",
    label: "Leak Analysis",
    description: "Review patterns across comparable samples of your own play.",
    empty: "No analysis available",
  },
  {
    slug: "hand-lab",
    label: "Hand Lab",
    description: "Build and review off-table scenarios.",
    empty: "Start a study draft",
  },
  {
    slug: "import-data",
    label: "Import Data",
    description: "Add completed hands to your post-session study library.",
    empty: "File import is pending",
  },
  {
    slug: "settings",
    label: "Settings",
    description: "Manage your PokerIQ workspace preferences.",
    empty: "Workspace preferences are pending",
  },
] as const;

export const overview = {
  slug: "",
  label: "Overview",
  description: "Review your completed sessions and study library.",
} as const;

export function getSection(slug: string) {
  return sections.find((section) => section.slug === slug);
}

export function sectionHref(section: { slug: string }) {
  return `/${section.slug}`;
}
