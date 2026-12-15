(() => {
  "use strict";

  const app = window.travelChecklist;
  const transport = window.travelSyncTransport;
  const merge = window.travelMergeSnapshots;
  const byId = (id) => document.getElementById(id);
  const dialog = byId("sync-dialog");
  const endpoint = dialog.dataset.endpoint;
  if (!app || !transport || !merge || !endpoint || location.protocol !== "https:") return;

  const sessionKey = "viagem-fim-de-ano.sync.v1";
  const checklistKey = "viagem-fim-de-ano.checklist.v2";
  const backupKey = "viagem-fim-de-ano.sync.backup";
  const linkPrefix = "#lista=";
  const open = byId("sync-open");
  const createButton = byId("sync-create");
  const joinButton = byId("sync-join");
  const copyButton = byId("sync-copy");
  const retryButton = byId("sync-retry");
  const backupButton = byId("sync-backup");
  const shareLink = byId("sync-link");

  let session = readSession();
  let incoming = location.hash.startsWith(linkPrefix) ? location.hash.slice(linkPrefix.length) : "";
  let state = "local";
  let message = "";
  let failed = false;
  let busy = false;
  let timer;
  let clientSecret;
  let client;

  if (incoming) history.replaceState(history.state, "", `${location.pathname}${location.search}`);
  if (!transport.isSecret(incoming) || (incoming === session?.secret && !session.joining)) incoming = "";

  function readLocal(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  }

  function setSession(value) {
    if (value) localStorage.setItem(sessionKey, JSON.stringify(value));
    else localStorage.removeItem(sessionKey);
    session = value;
  }

  function readSession() {
    const stored = readLocal(sessionKey);
    return transport.isSecret(stored?.secret) && Number.isSafeInteger(stored.revision) && stored.revision >= 0 &&
      Array.isArray(stored.base?.categories) && Array.isArray(stored.base?.items) ? stored : null;
  }

  function sameSession(active) {
    const stored = readSession();
    return stored?.secret === active.secret && stored.revision === active.revision && stored.joining === active.joining;
  }

  function withSyncLock(job) {
    return navigator.locks ? navigator.locks.request(sessionKey, job) : job();
  }

  function signature({ categories, items }) {
    return JSON.stringify([
      categories.map(({ id, name }) => [id, name]),
      items.map(({ id, category, name, detail, checked }) => [id, category, name, detail, checked]),
    ]);
  }

  function sameList(left, right) {
    return signature(left) === signature(right);
  }

  function display() {
    const description = byId("sync-description");
    if (incoming) {
      description.textContent = "Abra a lista compartilhada neste aparelho. Uma cópia da lista atual ficará guardada aqui.";
    } else if (session?.revision > 0) {
      description.textContent = "Abra o link privado em outro aparelho para usar a mesma lista e compartilhar as alterações.";
    } else {
      description.textContent = "Envie os itens, as categorias e as marcações salvos neste aparelho para começar a compartilhar a lista.";
    }

    const notice = byId("sync-status");
    notice.textContent = message;
    notice.hidden = !message;
    notice.toggleAttribute("data-error", failed);
    open.dataset.state = state;
    createButton.hidden = Boolean(session || incoming);
    joinButton.hidden = !incoming;
    copyButton.hidden = Boolean(incoming) || !(session?.revision > 0);
    retryButton.hidden = !session || !failed || Boolean(incoming);
    backupButton.hidden = !readLocal(backupKey) || Boolean(incoming);
    for (const button of [createButton, joinButton, copyButton, retryButton]) button.disabled = busy;
  }

  function setStatus(next, text = "", isError = false) {
    state = next;
    message = text;
    failed = isError;
    display();
  }

  function connection(secret) {
    if (secret !== clientSecret) {
      clientSecret = secret;
      client = transport.connect(endpoint, secret).catch((error) => {
        clientSecret = undefined;
        throw error;
      });
    }
    return client;
  }

  function schedule(delay) {
    clearTimeout(timer);
    if ((session || readSession()) && !incoming && document.visibilityState !== "hidden") timer = setTimeout(syncNow, delay);
  }

  function finishJoin(joining) {
    if (!sameSession(joining)) return false;
    app.apply(joining.base);
    if (!sameSession(joining)) return false;

    const persisted = readLocal(checklistKey);
    if (!persisted || !sameList(persisted, joining.base)) throw new Error("Não foi possível guardar a lista neste aparelho.");
    setSession({ secret: joining.secret, revision: joining.revision, base: joining.base });
    return true;
  }

  function adoptSession(stored) {
    if (stored.joining) return finishJoin(stored);
    if (session?.secret !== stored.secret || session.joining) {
      const latest = readLocal(checklistKey) ?? stored.base;
      if (!sameSession(stored)) return false;
      if (!sameList(app.snapshot(), latest)) app.apply(latest);
    }
    session = stored;
    return true;
  }

  async function publish(remote, api, active) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (!sameSession(active)) return;
      if (active.revision > 0 && (!remote || remote.revision < active.revision)) {
        throw new Error("A versão compartilhada está temporariamente indisponível.");
      }

      const local = app.snapshot();
      const next = remote ? merge(active.base, local, remote.snapshot, app.createId) : local;
      if (!sameSession(active)) return;
      if (remote && sameList(next, remote.snapshot)) {
        if (!sameList(local, next)) app.apply(next);
        if (!sameSession(active)) return;
        setSession({ ...active, revision: remote.revision, base: next });
        return false;
      }

      const written = await api.write(remote?.revision ?? 0, next);
      if (!sameSession(active)) return;
      if (written.conflict) {
        remote = await api.read();
        continue;
      }

      const latest = app.snapshot();
      const combined = sameList(local, latest) ? next : merge(local, latest, next, app.createId);
      if (!sameSession(active)) return;
      if (!sameList(latest, combined)) app.apply(combined);
      if (!sameSession(active)) return;
      setSession({ ...active, revision: written.revision, base: next });
      return !sameList(combined, next);
    }
    throw new Error("A lista mudou em outro aparelho. Vamos tentar novamente.");
  }

  async function syncNow() {
    if (busy || incoming) return;
    busy = true;
    setStatus("pending", "Sincronizando…");
    let delay = 15000;
    try {
      const outcome = await withSyncLock(async () => {
        const stored = readSession();
        if (!stored) {
          session = null;
          return "local";
        }
        if (!adoptSession(stored)) return "retry";
        const active = session;
        const api = await connection(active.secret);
        if (!sameSession(active)) return "retry";
        const changedWhileSaving = await publish(await api.read(), api, active);
        if (changedWhileSaving === undefined) return "retry";
        if (changedWhileSaving) delay = 350;
        return "synced";
      });
      if (outcome === "retry") delay = 350;
      else setStatus(outcome, outcome === "synced" ? "Lista sincronizada." : "");
    } catch {
      delay = 25000;
      setStatus("pending", "Sincronização pendente. As alterações estão guardadas neste aparelho.", true);
    } finally {
      busy = false;
      display();
      schedule(delay);
    }
  }

  createButton.addEventListener("click", async () => {
    if (busy || incoming) return;
    busy = true;
    try {
      await withSyncLock(() => {
        const stored = readSession();
        if (!stored) setSession({ secret: transport.generateSecret(), revision: 0, base: app.snapshot() });
      });
    } catch {
      setStatus("local", "Este navegador não permitiu guardar o acesso à lista compartilhada.", true);
      return;
    } finally {
      busy = false;
      display();
    }
    await syncNow();
  });

  joinButton.addEventListener("click", async () => {
    if (busy || !incoming) return;
    busy = true;
    setStatus("pending", "Carregando a lista compartilhada…");
    try {
      const secret = incoming;
      const api = await connection(secret);
      const remote = await api.read();
      if (!remote) throw new Error("O link privado não está disponível.");
      await withSyncLock(() => {
        const previousSession = readSession();
        const previous = readLocal(checklistKey) ?? app.snapshot();
        if (!sameList(previous, remote.snapshot)) localStorage.setItem(backupKey, JSON.stringify(previous));

        // Mark the change before replacing the checklist so other tabs can suspend old writes.
        const joining = { secret, revision: remote.revision, base: remote.snapshot, joining: transport.generateSecret() };
        setSession(joining);
        try {
          if (!finishJoin(joining)) throw new Error("A lista compartilhada mudou em outra aba.");
        } catch (error) {
          if (sameSession(joining)) {
            app.apply(previous);
            setSession(previousSession);
          }
          throw error;
        }
      });
      incoming = "";
      setStatus("synced", "Este aparelho já está conectado à lista compartilhada.");
      schedule(15000);
    } catch (error) {
      setStatus(session ? "pending" : "local", error.message || "Não foi possível abrir a lista compartilhada.", true);
    } finally {
      busy = false;
      display();
    }
  });

  function shareUrl(secret) {
    const url = new URL(location.href);
    url.hash = `${linkPrefix}${secret}`;
    return url.href;
  }

  copyButton.addEventListener("click", async () => {
    const stored = readSession();
    if (!stored || stored.joining || stored.revision === 0) return;
    const url = shareUrl(stored.secret);
    try {
      await navigator.clipboard.writeText(url);
      setStatus(state, "Link privado copiado.");
    } catch {
      byId("sync-link-field").hidden = false;
      shareLink.value = url;
      shareLink.select();
    }
  });

  backupButton.addEventListener("click", () => {
    const content = JSON.stringify(readLocal(backupKey), null, 2);
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "bora-viajar-copia-local.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function openDialog() {
    display();
    if (!dialog.open) dialog.showModal();
  }

  open.addEventListener("click", openDialog);
  byId("sync-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    byId("sync-link-field").hidden = true;
    shareLink.value = "";
    if (incoming && !busy) {
      incoming = "";
      schedule(0);
    }
  });
  retryButton.addEventListener("click", syncNow);
  document.addEventListener("travel-checklist-change", () => schedule(350));
  document.addEventListener("visibilitychange", () => schedule(0));
  window.addEventListener("online", () => schedule(0));
  window.addEventListener("storage", ({ key }) => {
    if (key === sessionKey || key === null) schedule(0);
  });

  open.hidden = false;
  if (incoming) openDialog();
  else schedule(0);
})();
