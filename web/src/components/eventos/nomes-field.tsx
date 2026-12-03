"use client";

export function NomesField({
  label, placeholder, nomes, onChange, sugestoes,
}: {
  label: string; placeholder: string; nomes: string[]; onChange: (nomes: string[]) => void;
  sugestoes?: string[];
}) {
  const lista = nomes.length > 0 ? nomes : [""];
  const datalistId = `sugestoes-${label.replace(/\W+/g, "-").toLowerCase()}`;

  function setNome(idx: number, v: string) {
    const next = [...lista];
    next[idx] = v;
    onChange(next);
  }

  function adicionar() {
    onChange([...lista, ""]);
  }

  function remover(idx: number) {
    onChange(lista.filter((_, i) => i !== idx));
  }

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-neutral-600">{label}</label>
      {sugestoes && sugestoes.length > 0 && (
        <datalist id={datalistId}>
          {sugestoes.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
      <div className="space-y-2">
        {lista.map((nome, idx) => (
          <div key={idx} className="flex gap-2">
            <input
              value={nome}
              onChange={(e) => setNome(idx, e.target.value)}
              placeholder={placeholder}
              list={sugestoes ? datalistId : undefined}
              className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-violet-500"
            />
            <button onClick={() => remover(idx)} className="px-2 text-neutral-400 hover:text-red-500">✕</button>
          </div>
        ))}
      </div>
      <button onClick={adicionar} className="mt-2 text-xs text-violet-600 hover:underline">+ adicionar</button>
    </div>
  );
}

export function NomesView({ label, nomes }: { label: string; nomes: string[] }) {
  if (nomes.length === 0) return null;
  return (
    <p className="text-xs text-neutral-500">
      {label}: <strong className="text-neutral-700">{nomes.join(", ")}</strong>
    </p>
  );
}
