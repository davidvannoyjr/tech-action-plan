import Link from "next/link";
import { PRODUCT_NAME } from "@/lib/brand";

export default function Home() {
  return (
    <>
      <header className="top"><div><span className="brand">{PRODUCT_NAME}</span><Link href="/sign-in">Sign in</Link></div></header>
      <main className="wrap hero">
        <p className="sub">For agents at any brokerage</p>
        <h1>Your real estate business, run every day.</h1>
        <p className="sub" style={{ fontSize: 18 }}>
          It reads your CRM each morning. It tells you who to call, which deadline is next, and what to post.
          You approve anything a client sees.
        </p>
        <div><Link className="btn" href="/sign-up">Join the beta for $59 a month</Link></div>
        <p className="sub">Works with Follow Up Boss today. Lofty, Sure Send, and GoHighLevel are next.</p>
      </main>
    </>
  );
}
