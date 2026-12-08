"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reenviarConvite, togglePortalUsuario, excluirPortalUsuario } from "./_actions";

type Props = {
  clienteId: number;
  id: number;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  ativo: boolean;
  criadoEm: string;
  role: string;
};

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin", operador: "Operador", atendente: "Atendente", pizzaiolo: "Pizzaiolo",
};
const ROLE_CLS: Record<string, string> = {
  admin: "bg-violet-100 text-violet-700",
  operador: "bg-neutral-100 text-neutral-600",
  atendente: "bg-blue-100 text-blue-700",
  pizzaiolo: "bg-amber-100 text-amber-700",
};

export function UsuarioRow({ clienteId, id, nome, email, telefone, ativo, criadoEm, role }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const pendente = !nome;

  function onReenviar() {
    setErro(null);
    startTransition(async () => {
      const r = await reenviarConvite(id, clienteId);
      if (!r.ok) setErro(r.erro);
      router.refresh();
    });
  }

  function onToggle() {
    startTransition(async () => {
      await togglePortalUsuario(id, clienteId, ativo);
      router.refresh();
    });
  }

  function onExcluir() {
    if (!confirm(pendente ? "Excluir este convite pendente?" : "Excluir este usuário do portal?")) return;
    startTransition(async () => {
      await excluirPortalUsuario(id, clienteId);
      router.refresh();
    });
  }

  return (
    <tr className="hover:bg-neutral-50">
      <td className="px-4 py-2.5 font-medium text-neutral-800">
        {pendente ? <span className="text-neutral-400">Convite pendente</span> : nome}
      </td>
      <td className="px-4 py-2.5 text-neutral-500">{email ?? "—"}</td>
      <td className="px-4 py-2.5 text-neutral-500">{telefone ?? "—"}</td>
      <td className="px-4 py-2.5">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_CLS[role] ?? ROLE_CLS.operador}`}>
          {ROLE_LABEL[role] ?? "Operador"}
        </span>
      </td>
      <td className="px-4 py-2.5 text-neutral-400">
        {new Date(criadoEm).toLocaleDateString("pt-BR")}
      </td>
      <td className="px-4 py-2.5 text-right">
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onReenviar}
            disabled={pending}
            className="text-xs font-medium text-violet-600 hover:underline disabled:opacity-60"
          >
            {pending ? "..." : pendente ? "Reenviar convite" : "Redefinir senha"}
          </button>
          <button
            type="button"
            onClick={onToggle}
            disabled={pending}
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
              ativo
                ? "bg-green-50 text-green-700 hover:bg-red-50 hover:text-red-700"
                : "bg-neutral-100 text-neutral-500 hover:bg-green-50 hover:text-green-700"
            }`}
          >
            {ativo ? "Ativo" : "Inativo"}
          </button>
          <button
            type="button"
            onClick={onExcluir}
            disabled={pending}
            className="text-xs font-medium text-neutral-400 hover:text-red-600 disabled:opacity-60"
            title="Excluir"
          >
            Excluir
          </button>
        </div>
        {erro && <p className="mt-1 text-right text-[11px] text-red-600">{erro}</p>}
      </td>
    </tr>
  );
}
