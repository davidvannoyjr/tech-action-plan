import Link from "next/link";
import { Suspense } from "react";
import { requireMember } from "@/lib/session";
import { PRODUCT_NAME } from "@/lib/brand";

// Every page under /app calls requireMember() itself. That is the access gate.
async function WorkspaceName() {
  const member = await requireMember();
  return <span className="sub">{member.workspaceName}</span>;
}

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <>
      <header className="top"><div><Link className="brand" href="/app">{PRODUCT_NAME}</Link><Suspense fallback={null}><WorkspaceName /></Suspense></div></header>
      {children}
      <nav className="tabs" aria-label="Main">
        <Link href="/app">Today</Link>
        <Link href="/app/leads">Leads</Link>
        <Link href="/app/connect">CRM</Link>
        <Link href="/app/billing">Billing</Link>
        <Link href="/app/settings">Layout</Link>
      </nav>
    </>
  );
}
