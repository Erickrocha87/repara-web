"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";

import { AvatarDoGestor } from "@/features/shell/AvatarDoGestor";
import { ROTULO_DO_PAPEL } from "@/features/shell/GestorBadge";
import type { PerfilDoGestor } from "@/server/painel/dominio";
import { Aviso } from "@/ui/Aviso";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/Field";
import { avisarSucesso } from "@/ui/Notificacoes";

import { enviarFoto, removerFoto, salvarNome } from "./actions";
import {
  erroDeFoto,
  erroDeNome,
  ESTADO_PERFIL_INICIAL,
  normalizarNome,
  NOME_MAX,
  type EstadoPerfil,
} from "./estado";

/** Toast on success, once per answer (each answer carries its own number). */
function useAvisoDeSucesso(estado: EstadoPerfil) {
  const avisado = useRef(0);
  useEffect(() => {
    if (estado.tipo === "sucesso" && estado.numero !== avisado.current) {
      avisado.current = estado.numero;
      avisarSucesso(estado.mensagem, { id: "perfil" });
    }
  }, [estado]);
}

/**
 * "Meu perfil": the photo (choose a file and it is sent at once, with a local preview meanwhile;
 * remove it to show the initials) and the name (saved on demand). E-mail and role are read-only:
 * an administrator changes those. Successes are toasts; a failure stays beside what failed.
 */
export function FormularioPerfil({ perfil }: { perfil: PerfilDoGestor }) {
  return (
    <div className="flex w-full flex-col gap-6">
      <SecaoFoto perfil={perfil} />
      <SecaoNome perfil={perfil} />
      <section
        aria-labelledby="titulo-conta"
        className="flex flex-col gap-4 rounded-14 bg-white p-6 shadow-[inset_0_0_0_1px_var(--color-line)]"
      >
        <h2 id="titulo-conta" className="text-[18px] font-extrabold tracking-[-0.01em] text-ink">
          Conta
        </h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-[13.5px] font-bold text-ink-3">E-mail</dt>
            <dd className="text-[15.5px] break-all text-ink">{perfil.email}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-[13.5px] font-bold text-ink-3">Papel</dt>
            <dd className="text-[15.5px] text-ink">{ROTULO_DO_PAPEL[perfil.papel]}</dd>
          </div>
        </dl>
        <p className="text-[14px] text-ink-3">Para mudar o e-mail ou o papel, fale com um administrador do painel.</p>
      </section>
    </div>
  );
}

function SecaoFoto({ perfil }: { perfil: PerfilDoGestor }) {
  const idDica = useId();
  const formulario = useRef<HTMLFormElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<string | undefined>(undefined);
  const [erroLocal, setErroLocal] = useState<string | undefined>(undefined);

  const [estadoEnvio, acaoEnvio, enviando] = useActionState(async (anterior: EstadoPerfil, dados: FormData) => {
    const novo = await enviarFoto(anterior, dados);
    setPrevia(undefined);
    if (campo.current) campo.current.value = "";
    return novo;
  }, ESTADO_PERFIL_INICIAL);
  const [estadoRemocao, acaoRemocao, removendo] = useActionState(removerFoto, ESTADO_PERFIL_INICIAL);
  useAvisoDeSucesso(estadoEnvio);
  useAvisoDeSucesso(estadoRemocao);

  // The object URL of the preview is released when it is replaced or the section unmounts.
  useEffect(() => () => {
    if (previa !== undefined) URL.revokeObjectURL(previa);
  }, [previa]);

  const erro =
    erroLocal ??
    (estadoEnvio.tipo === "erro" && !enviando ? estadoEnvio.mensagem : undefined) ??
    (estadoRemocao.tipo === "erro" && !removendo ? estadoRemocao.mensagem : undefined);
  const ocupado = enviando || removendo;

  return (
    <section
      aria-labelledby="titulo-foto"
      className="flex flex-col gap-5 rounded-14 bg-white p-6 shadow-[inset_0_0_0_1px_var(--color-line)] sm:flex-row sm:items-center"
    >
      <AvatarDoGestor nome={perfil.nome} fotoVersao={perfil.fotoVersao} tamanho={96} previa={previa} />
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="titulo-foto" className="text-[18px] font-extrabold tracking-[-0.01em] text-ink">
            Foto
          </h2>
          <p id={idDica} className="text-[14px] text-ink-3">
            JPG ou PNG de até 5 MB.
          </p>
        </div>
        {erro === undefined ? null : (
          <Aviso variante="erro" role="alert" className="font-semibold">
            {erro}
          </Aviso>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <form ref={formulario} action={acaoEnvio}>
            <input
              ref={campo}
              id="foto-do-perfil"
              type="file"
              name="foto"
              accept="image/jpeg,image/png"
              aria-describedby={idDica}
              className="sr-only"
              disabled={ocupado}
              onChange={(evento) => {
                const arquivo = evento.currentTarget.files?.[0];
                if (arquivo === undefined) return;
                const problema = erroDeFoto(arquivo);
                setErroLocal(problema);
                if (problema !== undefined) {
                  evento.currentTarget.value = "";
                  return;
                }
                setPrevia(URL.createObjectURL(arquivo));
                formulario.current?.requestSubmit();
              }}
            />
            <Button
              variant="secondary"
              pending={enviando}
              softDisabled={removendo}
              onClick={() => campo.current?.click()}
            >
              {perfil.fotoVersao === undefined ? "Enviar foto" : "Trocar foto"}
            </Button>
          </form>
          {perfil.fotoVersao === undefined ? null : (
            <form action={acaoRemocao}>
              <Button type="submit" variant="ghost" pending={removendo} softDisabled={enviando}>
                Remover foto
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

function SecaoNome({ perfil }: { perfil: PerfilDoGestor }) {
  const [nome, setNome] = useState(perfil.nome);
  const [estado, acao, salvando] = useActionState(salvarNome, ESTADO_PERFIL_INICIAL);
  useAvisoDeSucesso(estado);

  const limpo = normalizarNome(nome);
  const erroLocal = nome === "" ? undefined : erroDeNome(nome);
  const mudou = limpo !== perfil.nome;
  const erroDoServidor = estado.tipo === "erro" && !salvando ? estado.mensagem : undefined;

  return (
    <form
      action={acao}
      aria-label="Nome"
      className="flex flex-col gap-4 rounded-14 bg-white p-6 shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      <TextField
        label="Nome completo"
        name="nome"
        value={nome}
        onChange={(evento) => setNome(evento.target.value)}
        maxLength={NOME_MAX + 20}
        autoComplete="name"
        required
        error={erroLocal ?? erroDoServidor}
      />
      <div className="flex justify-end">
        <Button type="submit" variant="primary" pending={salvando} disabled={!mudou || erroLocal !== undefined || nome === ""}>
          Salvar nome
        </Button>
      </div>
    </form>
  );
}
