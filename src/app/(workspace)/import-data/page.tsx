import type { Metadata } from "next";
import { ImportWorkspace } from "@/components/imports/workspace";

export const metadata: Metadata = { title: "Import Data" };

export default function ImportDataPage() {
  return <ImportWorkspace />;
}
