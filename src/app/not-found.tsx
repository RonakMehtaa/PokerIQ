import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Page not found</h1>
      <Link className={buttonVariants("outline", "mt-5")} href="/">
        Back to Overview
      </Link>
    </>
  );
}
