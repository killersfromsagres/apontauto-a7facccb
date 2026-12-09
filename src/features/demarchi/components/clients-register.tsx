import { useRef, useState } from "react";
import { KeyRound, Pencil, Plus, Trash2, UserRound, ShieldCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createAccount, removeClientAccount, resetClientPassword, savePerson, updateClientAccount } from "../api";
import type { DemPerson } from "../domain";
import {
  CLIENT_TEMPORARY_PASSWORD,
  clientIdNumber,
  displayClientId,
  normalizeClientId,
} from "../../../../supabase/functions/_shared/demarchi-login";
import { Field, Modal, SearchBox } from "./shared";

export function ClientsRegister({
  people,
  refresh,
}: {
  people: DemPerson[];
  refresh: () => unknown;
}) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Partial<DemPerson> | null>(null);
  const [busy, setBusy] = useState(false);
  const saveLock = useRef(false);
  const [originalLoginId, setOriginalLoginId] = useState("");
  const [removing, setRemoving] = useState<DemPerson | null>(null);
  const [resetConfirmId, setResetConfirmId] = useState<string | null>(null);
  const [resetDoneId, setResetDoneId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const resetLock = useRef(false);
  async function resetPassword() {
    const id = editing?.id;
    if (!id || !editing?.user_id || resetConfirmId !== id || busy || saveLock.current || resetLock.current) return;
    resetLock.current = true;
    setResetting(true);
    try {
      await resetClientPassword(id);
      setResetConfirmId(null);
      setResetDoneId(id);
      toast.success("Senha temporária redefinida. O cliente deverá criar uma nova senha.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível redefinir a senha.");
    } finally {
      resetLock.current = false;
      setResetting(false);
    }
  }
  const clients = people.filter((p) => p.kind === "solicitante" && !p.removed_at);
  const filtered = clients.filter((p) =>
    `${p.name} ${p.login_id || ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section className="dem-clients-register">
      <div className="dem-section-title">
        <div>
          <h2>
            <UserRound size={20} />
            Clientes
          </h2>
          <p>Informe o nome e a numeração do ID. A senha temporária é definida automaticamente.</p>
        </div>
        <button
          type="button"
          className="dem-btn"
          onClick={() => {
            setResetConfirmId(null); setResetDoneId(null);
            setOriginalLoginId("");
            setEditing({ name: "", login_id: "", kind: "solicitante", active: true });
          }}
        >
          <Plus size={17} />
          Cadastrar cliente
        </button>
      </div>
      <div className="dem-client-register-summary">
        <KeyRound size={21} />
        <div>
          <strong>Acesso individual por ID e senha</strong>
          <p>O cliente acessa o portal com o ID definido por você.</p>
        </div>
        <span>{clients.filter((p) => p.active).length} ativo(s)</span>
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder="Buscar cliente por nome ou ID" />
      <div className="dem-people-grid">
        {filtered.map((p) => (
          <article className="dem-person-card" key={p.id}>
            <span className="dem-avatar">
              {p.name
                .split(" ")
                .slice(0, 2)
                .map((x) => x[0])
                .join("")}
            </span>
            <div>
              <h3>{p.name}</h3>
              <p className="dem-mono">
                ID: {p.login_id ? displayClientId(p.login_id) : "Não definido"}
              </p>
              <span className="dem-badge">{p.active ? "Ativo" : "Inativo"}</span>
            </div>
            <button
              type="button"
              className="dem-icon-btn"
              aria-label={`Editar cliente ${p.name}`}
              onClick={() => { setResetConfirmId(null); setResetDoneId(null); setOriginalLoginId(p.login_id || ""); setEditing({ ...p }); }}
            >
              <Pencil size={17} />
            </button>
            <button
              type="button"
              className="dem-icon-btn dem-remove-client"
              disabled={busy}
              aria-label={`Remover cliente ${p.name}`}
              title="Remover cliente"
              onClick={() => setRemoving(p)}
            >
              <Trash2 size={17} />
            </button>
          </article>
        ))}
      </div>
      {!filtered.length && (
        <div className="dem-empty">
          <UserRound size={32} />
          <h3>
            {clients.length ? "Nenhum cliente encontrado." : "Cadastre seu primeiro cliente."}
          </h3>
          <p>Informe o nome e a numeração do ID Sherwin.</p>
        </div>
      )}
      {editing && (
        <Modal
          title={editing.id ? "Editar cliente" : "Cadastrar cliente"}
          close={() => { if (!resetting && !busy) { setEditing(null); setResetConfirmId(null); } }}
        >
          <form
            className="dem-section-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || resetting || resetLock.current || saveLock.current) return;
              saveLock.current = true;
              setBusy(true);
              const newId = normalizeClientId(editing.login_id || "");
              const changed = !!editing.id && newId !== normalizeClientId(originalLoginId);
              try {
                if (editing.id && editing.user_id && changed)
                  await updateClientAccount({
                    personId: editing.id,
                    expectedLoginId: normalizeClientId(originalLoginId),
                    loginId: newId,
                    name: editing.name!.trim(),
                    active: !!editing.active,
                  });
                else if (editing.id)
                  await savePerson({
                    id: editing.id,
                    name: editing.name!.trim(),
                    active: editing.active,
                  });
                else
                  await createAccount({
                    name: editing.name!.trim(),
                    loginId: normalizeClientId(editing.login_id || ""),
                    password: CLIENT_TEMPORARY_PASSWORD,
                    kind: "solicitante",
                    specialty: "",
                  });
                await refresh();
                setEditing(null);
                toast.success(
                  editing.id
                    ? changed ? "ID atualizado. O cliente deverá usar o novo ID com a mesma senha." : "Cliente atualizado."
                    : "Cliente cadastrado. A senha temporária deverá ser substituída no primeiro acesso.",
                );
              } catch (e: any) {
                toast.error(e.message);
              } finally {
                saveLock.current = false;
                setBusy(false);
              }
            }}
          >
            <Field label="Nome do cliente">
              <input
                required
                minLength={2}
                maxLength={160}
                autoComplete="off"
                value={editing.name || ""}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="Nome completo do solicitante"
              />
            </Field>
            <Field
              label="ID de acesso"
              hint={
                editing.id
                  ? editing.user_id
                    ? "Altere a numeração para atualizar também o login. A senha e os chamados serão preservados."
                    : "Vincule uma conta de acesso antes de alterar o ID."
                  : `Preencha somente os números. Login: Sherwin${clientIdNumber(editing.login_id || "") || "001234"}.`
              }
            >
              <div className="dem-id-compose">
                <span aria-hidden="true">Sherwin</span>
                <input
                  required
                  aria-label="Numeração do ID Sherwin"
                  inputMode="numeric"
                  minLength={1}
                  maxLength={33}
                  pattern="[0-9]{1,33}"
                  readOnly={!!editing.id && !editing.user_id}
                  disabled={busy || resetting}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  value={clientIdNumber(editing.login_id || "")}
                  onChange={(e) => setEditing({ ...editing, login_id: e.target.value.replace(/[^0-9]/g, "").slice(0, 33) })}
                  placeholder="001234"
                />
              </div>
            </Field>
            {editing.id && editing.user_id && normalizeClientId(editing.login_id || "") !== normalizeClientId(originalLoginId) && (
              <p className="dem-help" role="status">
                Ao salvar, o acesso será atualizado para {displayClientId(normalizeClientId(editing.login_id || ""))}. Informe o novo ID ao cliente.
              </p>
            )}
            {!editing.id && (
              <Field label="Senha temporária" hint="Entregue individualmente ao cliente. A troca é obrigatória no primeiro acesso.">
                <input type="text" value={CLIENT_TEMPORARY_PASSWORD} readOnly autoComplete="off" />
              </Field>
            )}
            {editing.id && (
              <label className="dem-check">
                <input
                  type="checkbox"
                  checked={editing.active}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                />
                Cliente ativo no portal
              </label>
            )}
            {editing.id && editing.user_id && (
              <section className="dem-credential-card" aria-label="Segurança do acesso">
                <div className="dem-credential-heading">
                  <ShieldCheck size={21} strokeWidth={1.7} aria-hidden="true" />
                  <div><h3>Segurança do acesso</h3><p>Redefina a senha sem alterar o ID ou os chamados do cliente.</p></div>
                </div>
                {resetDoneId === editing.id && <p className="dem-credential-success" role="status">Senha temporária redefinida. Troca obrigatória no próximo acesso.</p>}
                {resetConfirmId === editing.id ? (
                  <div className="dem-credential-confirm">
                    <p>Redefinir a senha de <strong>{editing.name}</strong> para <strong>{CLIENT_TEMPORARY_PASSWORD}</strong>? Confirme apenas a pedido do titular. A senha anterior deixará de funcionar.</p>
                    <div className="dem-credential-actions">
                      <button type="button" className="dem-btn dem-btn-secondary" disabled={resetting || busy} onClick={() => setResetConfirmId(null)}>Cancelar</button>
                      <button type="button" className="dem-btn dem-credential-reset" disabled={resetting || busy} onClick={() => void resetPassword()}>
                        {resetting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}
                        {resetting ? "Redefinindo…" : "Confirmar redefinição"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="dem-btn dem-btn-secondary dem-credential-button" disabled={busy || resetting || !editing.active} onClick={() => { setResetDoneId(null); setResetConfirmId(editing.id!); }}>
                    <KeyRound size={16} aria-hidden="true" /> Resetar senha padrão
                  </button>
                )}
                {!editing.active && <small>O cadastro precisa estar ativo para redefinir a senha.</small>}
              </section>
            )}
            {editing.id && !editing.user_id && <p className="dem-help">Este cadastro não possui conta de acesso vinculada.</p>}
            <button type="submit" className="dem-btn" disabled={busy || resetting || (!!editing.id && resetConfirmId === editing.id)}>
              {busy ? "Salvando…" : editing.id ? "Salvar alterações" : "Criar acesso do cliente"}
            </button>
          </form>
        </Modal>
      )}
      {removing && (
        <Modal
          title="Remover cliente"
          close={() => {
            if (!busy) setRemoving(null);
          }}
        >
          <div className="dem-section-form">
            <p>
              Remover o acesso de <strong>{removing.name}</strong>
              {removing.login_id && <> ({displayClientId(removing.login_id)})</>}?
            </p>
            <p className="dem-help">
              O cliente não poderá mais acessar o portal. Os chamados e o histórico serão
              preservados.
            </p>
            <div className="dem-removal-actions">
              <button
                type="button"
                className="dem-btn dem-btn-secondary"
                disabled={busy}
                onClick={() => setRemoving(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="dem-btn dem-btn-danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await removeClientAccount(removing.id);
                    await refresh();
                    setRemoving(null);
                    toast.success("Acesso do cliente removido.");
                  } catch (e: any) {
                    toast.error(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Removendo…" : "Remover acesso"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
