"use strict";

const categories = [
  {
    id: "documents",
    name: "Documentos",
    items: [
      ["CNH e documento do carro", "Deixe os documentos à mão para a viagem."],
      ["RG ou passaporte", "Confira o documento de cada pessoa que vai viajar."],
      ["Reservas e comprovantes", "Salve os dados da hospedagem e os horários de chegada."],
      ["Cartões e um pouco de dinheiro", "Separe o que pode precisar em pedágios e paradas."],
      ["Contatos importantes", "Guarde os números da hospedagem e da assistência do carro."],
    ],
  },
  {
    id: "luggage",
    name: "Bagagem",
    items: [
      ["Roupas e calçados", "Separe as trocas, o pijama e a roupa da virada."],
      ["Itens de higiene", "Inclua escova, pasta, desodorante e protetor solar."],
      ["Remédios de uso pessoal", "Separe os itens que costuma usar durante a viagem."],
      ["Carregadores e cabos", "Junte os carregadores dos aparelhos que vão na mala."],
      ["Sacola para roupa usada", "Guarde uma sacola dobrada em um bolso da mala."],
    ],
  },
  {
    id: "car",
    name: "Carro",
    items: [
      ["Combustível para a saída", "Confira o nível e planeje onde abastecer no caminho."],
      ["Pneus e estepe", "Confira a calibragem antes de pegar a estrada."],
      ["Rota e mapas no celular", "Baixe os mapas do trajeto para consultar sem sinal."],
      ["Água e lanches", "Deixe a garrafa e os lanches em uma bolsa fácil de alcançar."],
      ["Paradas no caminho", "Combine onde vocês podem descansar e fazer refeições."],
    ],
  },
  {
    id: "home",
    name: "Casa",
    items: [
      ["Portas e janelas", "Revise as trancas antes de sair."],
      ["Lixo e alimentos perecíveis", "Tire o lixo e confira o que pode estragar na geladeira."],
      ["Luzes e aparelhos", "Confira o que deve ficar desligado durante a viagem."],
      ["Chaves de casa", "Guarde um jogo de chaves em um lugar fácil de lembrar."],
      ["Plantas e animais", "Combine os cuidados necessários para os dias fora."],
    ],
  },
];

const storageKey = "viagem-fim-de-ano.checklist.v1";
const byId = (id) => document.getElementById(id);
const categoryFilters = byId("category-filters");
const pendingOnly = byId("pending-only");
const checklistGroups = byId("checklist-groups");
const progressBar = byId("progress-bar");
const progressCategories = byId("progress-categories");
const itemDialog = byId("item-dialog");
const itemForm = byId("item-form");
const itemName = byId("item-name");
const itemDetail = byId("item-detail");
const itemCategory = byId("item-category");
const itemDelete = byId("item-delete");
const reviewDialog = byId("review-dialog");
const reviewTitle = byId("review-title");
const reviewDone = byId("review-done");
const reviewNext = byId("review-next");
const reviewFinish = byId("review-finish");

reviewTitle.setAttribute("aria-live", "polite");

let activeCategory = "all";
let editingId = null;
let reviewIndex = 0;
let reviewItemId = null;
let items = loadItems();

function defaultItems() {
  return categories.flatMap(({ id, items: entries }) =>
    entries.map(([name, detail], index) => ({
      id: `${id}-${index + 1}`,
      category: id,
      name,
      detail,
      checked: false,
    })),
  );
}

function readItems(value) {
  if (value === null) return defaultItems();

  try {
    const records = JSON.parse(value);
    if (!Array.isArray(records)) return defaultItems();

    const ids = new Set();
    const restored = [];
    for (const record of records) {
      if (
        !record ||
        typeof record.id !== "string" ||
        !record.id ||
        ids.has(record.id) ||
        typeof record.name !== "string" ||
        !record.name.trim() ||
        !categories.some(({ id }) => id === record.category)
      ) {
        continue;
      }

      ids.add(record.id);
      restored.push({
        id: record.id,
        name: record.name,
        detail: typeof record.detail === "string" ? record.detail : "",
        category: record.category,
        checked: record.checked === true,
      });
    }

    return records.length && !restored.length ? defaultItems() : restored;
  } catch {
    return defaultItems();
  }
}

function loadItems() {
  try {
    return readItems(localStorage.getItem(storageKey));
  } catch {
    setStorageStatus(false);
    return defaultItems();
  }
}

function setStorageStatus(available) {
  const status = byId("storage-status");
  status.classList.toggle("storage-unavailable", !available);
  status.textContent = available ? "Salvo neste dispositivo" : "Salvo só nesta sessão";
}

function saveItems() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items));
    setStorageStatus(true);
  } catch {
    setStorageStatus(false);
  }
}

function announce(message) {
  byId("live-status").textContent = message;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function iconElement(tag, className, name) {
  const node = element(tag, className);
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = window.travelIcons?.[name] ?? "";
  return node;
}

function renderProgress() {
  const completed = items.filter((item) => item.checked).length;
  const percent = items.length ? Math.round((completed / items.length) * 100) : 0;
  byId("progress-percent").textContent = `${percent}%`;
  byId("progress-completed").textContent = completed;
  byId("progress-total").textContent = items.length;
  progressBar.max = Math.max(items.length, 1);
  progressBar.value = completed;
  progressBar.setAttribute("aria-valuetext", `${completed} de ${items.length} itens marcados`);

  const rows = categories.map(({ id, name }) => {
    const entries = items.filter((item) => item.category === id);
    const count = entries.filter((item) => item.checked).length;
    const row = element("div", "category-progress-row");
    const dot = element("span", "category-dot");
    dot.dataset.category = id;
    dot.setAttribute("aria-hidden", "true");
    row.append(dot, element("span", "category-name", name), element("span", "category-count", `${count}/${entries.length}`));
    return row;
  });
  progressCategories.replaceChildren(...rows);
}

function renderItem(item) {
  const row = element("li", "checklist-item");
  row.dataset.itemId = item.id;
  row.classList.toggle("is-checked", item.checked);

  const checkbox = element("input", "item-checkbox");
  checkbox.type = "checkbox";
  checkbox.checked = item.checked;
  const name = element("span", "item-name", item.name);
  const nameId = `item-name-${item.id}`;
  name.id = nameId;
  checkbox.setAttribute("aria-labelledby", nameId);

  const label = element("label", "item-label");
  const copy = element("span", "item-copy");
  copy.append(name);
  if (item.detail) {
    const detail = element("span", "item-detail", item.detail);
    detail.id = `item-detail-${item.id}`;
    checkbox.setAttribute("aria-describedby", detail.id);
    copy.append(detail);
  }
  label.append(checkbox, iconElement("span", "item-check", "check"), copy);

  const edit = element("button", "item-edit");
  edit.type = "button";
  edit.setAttribute("aria-label", `Editar ${item.name}`);
  edit.append(iconElement("span", "item-edit-icon", "edit"));
  edit.addEventListener("click", () => openItemDialog(item));
  checkbox.addEventListener("change", () => {
    const hadFocus = document.activeElement === checkbox;
    const position = [...checklistGroups.querySelectorAll(".checklist-item")].indexOf(row);
    setChecked(item, checkbox.checked);
    if (hadFocus) restoreChecklistFocus(item.id, position, ".item-checkbox");
  });

  row.append(label, edit);
  return row;
}

function restoreChecklistFocus(itemId, position, selector) {
  const rows = [...checklistGroups.querySelectorAll(".checklist-item")];
  const row = rows.find(({ dataset }) => dataset.itemId === itemId) ?? rows[position] ?? rows.at(-1);
  (row?.querySelector(selector) ?? pendingOnly).focus({ preventScroll: true });
}

function renderChecklist() {
  const groups = [];
  for (const { id, name } of categories) {
    if (activeCategory !== "all" && activeCategory !== id) continue;

    const entries = items.filter((item) => item.category === id);
    const visible = pendingOnly.checked ? entries.filter((item) => !item.checked) : entries;
    if (!visible.length) continue;

    const completed = entries.filter((item) => item.checked).length;
    const group = element("section", "checklist-group");
    group.dataset.category = id;
    const header = element("div", "group-header");
    const heading = element("div", "group-heading");
    heading.append(element("h3", "", name));
    header.append(iconElement("span", "group-icon", id), heading, element("span", "group-count", `${completed}/${entries.length}`));

    const list = element("ul", "group-items");
    list.append(...visible.map(renderItem));
    group.append(header, list);
    groups.push(group);
  }

  if (!groups.length) {
    const empty = element("div", "empty-state");
    const heading = pendingOnly.checked ? "Nenhum item pendente" : "Sua lista está vazia aqui";
    const detail = pendingOnly.checked
      ? "Desative o filtro para ver todos os itens."
      : "Use “Adicionar item” para incluir o que falta lembrar.";
    empty.append(element("h3", "", heading), element("p", "", detail));
    groups.push(empty);
  }

  checklistGroups.replaceChildren(...groups);
}

function render() {
  for (const button of categoryFilters.querySelectorAll("[data-category]")) {
    const active = button.dataset.category === activeCategory;
    button.setAttribute("aria-pressed", String(active));
  }

  renderProgress();
  renderChecklist();
  if (reviewDialog.open) renderReview();
}

function setChecked(item, checked) {
  item.checked = checked;
  saveItems();
  render();
  announce(checked ? `${item.name} marcado como pronto.` : `${item.name} voltou para os pendentes.`);
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function openItemDialog(item) {
  editingId = item?.id ?? null;
  byId("item-dialog-title").textContent = item ? "Editar item" : "Adicionar item";
  byId("item-save").textContent = item ? "Salvar alterações" : "Adicionar item";
  itemName.setCustomValidity("");
  itemName.value = item?.name ?? "";
  itemDetail.value = item?.detail ?? "";
  itemCategory.value = item?.category ?? (activeCategory === "all" ? categories[0].id : activeCategory);
  itemDelete.hidden = !item;
  itemDialog.showModal();
  itemName.focus();
}

function saveItem(event) {
  event.preventDefault();

  const name = itemName.value.trim();
  if (!name) {
    itemName.setCustomValidity("Digite um nome para o item.");
    itemName.reportValidity();
    return;
  }

  const position = [...checklistGroups.querySelectorAll(".checklist-item")].findIndex(({ dataset }) => dataset.itemId === editingId);
  const category = itemCategory.value;
  const detail = itemDetail.value.trim();
  const existing = items.find(({ id }) => id === editingId);
  if (existing) {
    Object.assign(existing, { name, category, detail });
  } else {
    items.push({ id: newId(), name, category, detail, checked: false });
    if (activeCategory !== "all") activeCategory = category;
  }

  saveItems();
  itemDialog.close();
  render();
  if (existing) restoreChecklistFocus(existing.id, position, ".item-edit");
  announce(existing ? `${name} atualizado.` : `${name} adicionado à lista.`);
}

function deleteItem() {
  const index = items.findIndex(({ id }) => id === editingId);
  if (index === -1) return;

  const position = [...checklistGroups.querySelectorAll(".checklist-item")].findIndex(({ dataset }) => dataset.itemId === editingId);
  const [removed] = items.splice(index, 1);
  saveItems();
  itemDialog.close();
  render();
  restoreChecklistFocus(removed.id, position, ".item-edit");
  announce(`${removed.name} removido da lista.`);
}

function pendingItems() {
  return categories.flatMap(({ id }) => items.filter((item) => item.category === id && !item.checked));
}

function renderReview() {
  const pending = pendingItems();
  reviewIndex = reviewIndex < pending.length ? reviewIndex : 0;
  const item = pending[reviewIndex];
  reviewItemId = item?.id ?? null;
  byId("review-content").hidden = !item;
  byId("review-empty").hidden = Boolean(item);

  if (!item) {
    reviewFinish.focus();
    return;
  }

  const category = categories.find(({ id }) => id === item.category);
  const categoryLabel = byId("review-category");
  const detail = byId("review-detail");
  categoryLabel.textContent = category.name;
  categoryLabel.dataset.category = category.id;
  reviewTitle.textContent = item.name;
  detail.textContent = item.detail;
  detail.hidden = !item.detail;
  byId("review-count").textContent = `${reviewIndex + 1} de ${pending.length}`;
  reviewNext.disabled = pending.length < 2;
}

categoryFilters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-category]");
  if (!button) return;
  activeCategory = button.dataset.category;
  render();
});

pendingOnly.addEventListener("change", renderChecklist);
byId("add-item").addEventListener("click", () => openItemDialog());
byId("item-cancel").addEventListener("click", () => itemDialog.close());
byId("item-close").addEventListener("click", () => itemDialog.close());
itemForm.addEventListener("submit", saveItem);
itemName.addEventListener("input", () => itemName.setCustomValidity(""));
itemDelete.addEventListener("click", deleteItem);

byId("review-start").addEventListener("click", () => {
  reviewIndex = 0;
  reviewDialog.showModal();
  renderReview();
  if (reviewItemId) reviewTitle.focus();
});
byId("review-close").addEventListener("click", () => reviewDialog.close());
reviewFinish.addEventListener("click", () => reviewDialog.close());
reviewNext.addEventListener("click", () => {
  reviewIndex += 1;
  renderReview();
});
reviewDone.addEventListener("click", () => {
  const item = items.find(({ id }) => id === reviewItemId);
  if (item) setChecked(item, true);
});

window.addEventListener("storage", (event) => {
  if ((event.key !== storageKey && event.key !== null) || event.storageArea !== localStorage) return;
  items = readItems(event.newValue);
  if (reviewDialog.open) {
    const position = pendingItems().findIndex(({ id }) => id === reviewItemId);
    if (position >= 0) reviewIndex = position;
  }
  render();
});

render();
