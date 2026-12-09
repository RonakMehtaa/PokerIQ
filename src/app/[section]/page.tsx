import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { sectionIcons } from "@/components/workspace/section-icons";
import { getSection, sections } from "@/components/workspace/sections";

type SectionPageProps = { params: Promise<{ section: string }> };

export function generateStaticParams() {
  return sections.map(({ slug }) => ({ section: slug }));
}

export async function generateMetadata({
  params,
}: SectionPageProps): Promise<Metadata> {
  const { section } = await params;
  return { title: getSection(section)?.label ?? "Page not found" };
}

export default async function SectionPage({ params }: SectionPageProps) {
  const { section } = await params;
  const details = getSection(section);

  if (!details) notFound();

  const Icon = sectionIcons[details.slug];

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{details.label}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {details.description}
      </p>
      <Card
        aria-labelledby="section-status"
        className="mt-7 grid min-h-72 place-items-center px-6 py-12 text-center"
      >
        <div>
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon size={22} aria-hidden="true" />
          </div>
          <h2 id="section-status" className="font-semibold">
            {details.empty}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            This section is a placeholder in the application skeleton.
          </p>
          <Link href="/" className={buttonVariants("outline", "mt-5")}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Overview
          </Link>
        </div>
      </Card>
    </>
  );
}
