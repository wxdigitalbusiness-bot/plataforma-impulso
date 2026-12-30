"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function PortalNav({ itens }: { itens: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="border-t border-neutral-100">
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
        {itens.map((n) => {
          const ativo = pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={ativo ? "page" : undefined}
              className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition ${
                ativo
                  ? "border-violet-600 text-violet-700"
                  : "border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-900"
              }`}
            >
              {n.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
