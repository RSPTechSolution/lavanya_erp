"use client";
import Link from "@/components/Link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

type Item = { href: string; label: string; icon: string; badge?: number };

export function Nav({ main, monthEnd, admin, titles }: { main: Item[]; monthEnd: Item[]; admin: Item[]; titles: { monthEnd: string; admin: string; nav: string } }) {
  const path = usePathname();
  const isOn = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const render = (i: Item) => (
    <Link key={i.href} href={i.href} className={isOn(i.href) ? "on" : ""} aria-current={isOn(i.href) ? "page" : undefined}>
      <Icon name={i.icon} />
      {i.label}
      {i.badge ? <em>{i.badge}</em> : null}
    </Link>
  );
  return (
    <nav className="nav" aria-label={titles.nav}>
      {main.map(render)}
      <p>{titles.monthEnd}</p>
      {monthEnd.map(render)}
      {admin.length > 0 && <p>{titles.admin}</p>}
      {admin.map(render)}
    </nav>
  );
}
