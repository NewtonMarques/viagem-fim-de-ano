(() => {
  "use strict";

  if (location.protocol !== "https:") return;

  const app = window.travelChecklist;
  const layout = document.querySelector(".trip-layout");
  const status = document.getElementById("storage-status");
  const endpoint = "https://bora-viajar-sync-newton.newtonmarques.chatgpt.site";
  // This capability is public by design. The default page edits the existing shared list.
  const sharedList = "Zmt3W0Qoga3rTDdWSD5XORSfzzUaLI5WxK-3sIcf4vQ";
  const merge = window.travelMergeSnapshots;
  let client;
  let base;
  let busy = false;
  let timer;
  let dirty = false;

  function warnAboutUnsavedChanges(event) {
    event.preventDefault();
    event.returnValue = "";
  }

  function setDirty(value) {
    dirty = value;
    if (value) window.addEventListener("beforeunload", warnAboutUnsavedChanges);
    else window.removeEventListener("beforeunload", warnAboutUnsavedChanges);
  }

  function equivalent(left, right) {
    const fields = ({ categories, items }) => [
      categories.map(({ id, name }) => [id, name]),
      items.map(({ id, category, name, detail, checked }) => [id, category, name, detail, checked]),
    ];
    return JSON.stringify(fields(left)) === JSON.stringify(fields(right));
  }

  function show(message, failed = false) {
    status.textContent = message;
    status.classList.toggle("storage-unavailable", failed);
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(update, delay);
  }

  async function update() {
    if (busy) return;
    busy = true;
    let delay = 5000;
    try {
      client ??= await window.travelSyncTransport.connect(endpoint, sharedList);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const remote = await client.read();
        if (!remote || (base && remote.revision < base.revision)) throw new Error("Lista indisponível.");

        if (!base) {
          app.apply(remote.snapshot);
          base = remote;
          layout.hidden = false;
          show("Lista compartilhada");
          return;
        }

        const local = app.snapshot();
        const result = merge(base.snapshot, local, remote.snapshot, app.createId);
        if (equivalent(result, remote.snapshot)) {
          if (!equivalent(local, result)) app.apply(result);
          base = remote;
          setDirty(false);
          show("Lista compartilhada");
          return;
        }

        show("Salvando…");
        const written = await client.write(remote.revision, result);
        if (written.conflict) continue;

        const current = app.snapshot();
        const combined = merge(local, current, result, app.createId);
        if (!equivalent(current, combined)) app.apply(combined);
        base = { revision: written.revision, snapshot: result };
        setDirty(!equivalent(combined, result));
        if (dirty) delay = 0;
        else show("Salvo para todos");
        return;
      }
      throw new Error("A lista está sendo editada em outro aparelho.");
    } catch {
      show(dirty ? "Alterações pendentes. Tentando salvar…" : "Conexão indisponível. Tentando novamente…", true);
    } finally {
      busy = false;
      schedule(delay);
    }
  }

  document.addEventListener("travel-checklist-change", () => {
    setDirty(true);
    show("Salvando…");
    schedule(0);
  });
  window.addEventListener("online", () => schedule(0));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedule(0);
  });
  if (location.hash.startsWith("#lista=")) {
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  show("Carregando lista…");
  update();
})();
