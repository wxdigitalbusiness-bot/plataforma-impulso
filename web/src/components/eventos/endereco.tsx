"use client";

import { useState } from "react";

function isUrl(v: string) {
  return /^https?:\/\//i.test(v.trim());
}

export function EnderecoView({ endereco }: { endereco: string | null }) {
  const [copiado, setCopiado] = useState(false);
  if (!endereco) return null;
  const valor = endereco;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      // clipboard indisponível (ex: http sem permissão) — ignora
    }
  }

  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-neutral-500">
      {isUrl(endereco) ? (
        <a href={endereco} target="_blank" rel="noopener noreferrer" className="truncate text-violet-600 hover:underline">
          {endereco}
        </a>
      ) : (
        <span className="truncate">{endereco}</span>
      )}
      <button
        type="button"
        onClick={copiar}
        className="shrink-0 rounded px-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
        title="Copiar endereço/localização"
      >
        {copiado ? "✓ copiado" : "copiar"}
      </button>
    </p>
  );
}

export function EnderecoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-neutral-600">Endereço / localização</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Endereço, ou cole aqui o link de localização enviado no WhatsApp"
        className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-violet-500"
      />
    </div>
  );
}
