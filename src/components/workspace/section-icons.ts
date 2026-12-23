import {
  BarChart3,
  Calculator,
  CalendarDays,
  Clapperboard,
  ClipboardList,
  FileBarChart2,
  LayoutGrid,
  NotebookPen,
  ScanSearch,
  Settings,
  FlaskConical,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { overview, sections } from "./sections";

export const sectionIcons = {
  "": LayoutGrid,
  "live-poker": NotebookPen,
  sessions: CalendarDays,
  "hand-history": ClipboardList,
  players: Users,
  statistics: BarChart3,
  reports: FileBarChart2,
  "hand-replayer": Clapperboard,
  calculators: Calculator,
  "hand-lab": FlaskConical,
  "leak-analysis": ScanSearch,
  "import-data": Upload,
  settings: Settings,
} satisfies Record<
  typeof overview.slug | (typeof sections)[number]["slug"],
  LucideIcon
>;
