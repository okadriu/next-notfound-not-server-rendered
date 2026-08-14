import Link from "next/link";

export default function Home() {
  return (
    <main>
      <h1>Home</h1>
      <ul>
        <li>
          <Link href="/product/1">/product/1 — exists</Link>
        </li>
        <li>
          <Link href="/product/999">/product/999 — calls notFound()</Link>
        </li>
        <li>
          <Link href="/does-not-exist">/does-not-exist — unmatched URL</Link>
        </li>
      </ul>
    </main>
  );
}
