import { isUuid } from "@/application/poker/imports/model";
import type { Metadata } from "next";
import { ImportWorkspace } from "@/components/imports/workspace";

export const metadata: Metadata = { title: "Import Data" };

export default async function ImportDataPage({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string }>;
}) {
  const { batch } = await searchParams;
  return <ImportWorkspace batchId={isUuid(batch) ? batch : undefined} />;
}
