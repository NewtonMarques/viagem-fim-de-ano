"use strict";

const defaultCategoryDefinitions = [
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

const sharedChecklist = location.protocol === "https:";
if (sharedChecklist) document.querySelector(".trip-layout").hidden = true;

const storageKey = "viagem-fim-de-ano.checklist.v2";
const legacyStorageKey = "viagem-fim-de-ano.checklist.v1";
const byId = (id) => document.getElementById(id);
const categoryFilters = byId("category-filters");
const pendingOnly = byId("pending-only");
const checklistGroups = byId("checklist-groups");
const progressBar = byId("progress-bar");
const progressCategories = byId("progress-categories");
const addItem = byId("add-item");
const itemDialog = byId("item-dialog");
const itemForm = byId("item-form");
const itemName = byId("item-name");
const itemDetail = byId("item-detail");
const itemCategory = byId("item-category");
const itemDelete = byId("item-delete");
const categoriesDialog = byId("categories-dialog");
const categoryOverview = byId("category-overview");
const categoryManagerList = byId("category-manager-list");
const categoryNew = byId("category-new");
const categoryForm = byId("category-form");
const categoryName = byId("category-name");
const categoryDeleteForm = byId("category-delete-form");
const categoryDestination = byId("category-destination");
const categoryDeleteSubmit = byId("category-delete-submit");
const reviewDialog = byId("review-dialog");
const reviewTitle = byId("review-title");
const reviewDone = byId("review-done");
const reviewNext = byId("review-next");
const reviewFinish = byId("review-finish");

reviewTitle.setAttribute("aria-live", "polite");

let activeCategory = "all";
let editingId = null;
let editingCategoryId = null;
let reviewIndex = 0;
let reviewItemId = null;
let { categories, items } = loadState();

function defaultCategories() {
  return defaultCategoryDefinitions.map(({ id, name }) => ({ id, name }));
}

function defaultItems() {
  return defaultCategoryDefinitions.flatMap(({ id, items: entries }) =>
    entries.map(([name, detail], index) => ({
      id: `${id}-${index + 1}`,
      category: id,
      name,
      detail,
      checked: false,
    })),
  );
}

function defaultState() {
  return { categories: defaultCategories(), items: defaultItems() };
}

function readCategories(records) {
  const ids = new Set(["all"]);
  return records.flatMap((record) => {
    if (
      !record ||
      typeof record.id !== "string" ||
      !/^[a-zA-Z0-9_-]+$/.test(record.id) ||
      ids.has(record.id) ||
      typeof record.name !== "string" ||
      !record.name.trim()
    ) {
      return [];
    }

    ids.add(record.id);
    return [{ id: record.id, name: record.name }];
  });
}

function readItems(records, availableCategories) {
  const categoryIds = new Set(availableCategories.map(({ id }) => id));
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
      !categoryIds.has(record.category)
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

  return restored;
}

function readState(value) {
  if (value === null) return defaultState();

  try {
    const data = JSON.parse(value);
    if (Array.isArray(data)) {
      const legacyCategories = defaultCategories();
      const legacyItems = readItems(data, legacyCategories);
      return data.length && !legacyItems.length
        ? defaultState()
        : { categories: legacyCategories, items: legacyItems };
    }

    if (!Array.isArray(data?.categories) || !Array.isArray(data?.items)) return defaultState();

    const restoredCategories = readCategories(data.categories);
    return { categories: restoredCategories, items: readItems(data.items, restoredCategories) };
  } catch {
    return defaultState();
  }
}

function loadState() {
  if (sharedChecklist) return defaultState();
  try {
    return readState(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey));
  } catch {
    setStorageStatus(false);
    return defaultState();
  }
}

function setStorageStatus(available) {
  const status = byId("storage-status");
  status.classList.toggle("storage-unavailable", !available);
  status.textContent = available ? "Salvo neste dispositivo" : "Salvo só nesta sessão";
}

function saveState(notify = true) {
  if (sharedChecklist) {
    if (notify) document.dispatchEvent(new Event("travel-checklist-change"));
    return;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify({ categories, items }));
    setStorageStatus(true);
  } catch {
    setStorageStatus(false);
  }
  if (notify) document.dispatchEvent(new Event("travel-checklist-change"));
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

function categoryIcon(id) {
  return defaultCategoryDefinitions.some((category) => category.id === id) ? id : "folder";
}

function categoryOption({ id, name }) {
  const option = element("option", "", name);
  option.value = id;
  return option;
}

function renderCategoryFilters() {
  if (!categories.some(({ id }) => id === activeCategory)) activeCategory = "all";

  const existing = [...categoryFilters.querySelectorAll("button[data-category]")];
  const buttons = [{ id: "all", name: "Tudo" }, ...categories].map(({ id, name }) => {
    const button = existing.find(({ dataset }) => dataset.category === id) ?? element("button");
    button.type = "button";
    button.dataset.category = id;
    if (button.textContent !== name) button.textContent = name;
    button.setAttribute("aria-pressed", String(id === activeCategory));
    return button;
  });

  if (existing.length !== buttons.length || buttons.some((button, index) => button !== existing[index])) {
    const focused = document.activeElement;
    categoryFilters.replaceChildren(...buttons);
    if (existing.includes(focused)) (buttons.find((button) => button === focused) ?? buttons[0]).focus();
  }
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
    header.append(iconElement("span", "group-icon", categoryIcon(id)), heading, element("span", "group-count", `${completed}/${entries.length}`));

    const list = element("ul", "group-items");
    list.append(...visible.map(renderItem));
    group.append(header, list);
    groups.push(group);
  }

  if (!groups.length) {
    const empty = element("div", "empty-state");
    if (!categories.length) {
      empty.append(
        element("h3", "", "Crie uma categoria para começar"),
        element("p", "", "Use “Gerenciar categorias” para criar uma categoria e adicionar itens à lista."),
      );
    } else {
      const heading = pendingOnly.checked ? "Nenhum item pendente" : "Sua lista está vazia aqui";
      const detail = pendingOnly.checked
        ? "Desative o filtro para ver todos os itens."
        : "Use “Adicionar item” para incluir o que falta lembrar.";
      empty.append(element("h3", "", heading), element("p", "", detail));
    }
    groups.push(empty);
  }

  checklistGroups.replaceChildren(...groups);
}

function render() {
  renderCategoryFilters();
  addItem.disabled = !categories.length;
  renderProgress();
  renderChecklist();
  if (reviewDialog.open) renderReview();
}

function setChecked(item, checked) {
  item.checked = checked;
  saveState();
  render();
  announce(checked ? `${item.name} marcado como pronto.` : `${item.name} voltou para os pendentes.`);
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function openItemDialog(item) {
  if (!categories.length) return;

  editingId = item?.id ?? null;
  byId("item-dialog-title").textContent = item ? "Editar item" : "Adicionar item";
  byId("item-save").textContent = item ? "Salvar alterações" : "Adicionar item";
  itemName.setCustomValidity("");
  itemName.value = item?.name ?? "";
  itemDetail.value = item?.detail ?? "";
  renderItemCategories(item?.category ?? activeCategory);
  itemDelete.hidden = !item;
  itemDialog.showModal();
  itemName.focus();
}

function renderItemCategories(selected) {
  itemCategory.replaceChildren(...categories.map(categoryOption));
  itemCategory.value = categories.some(({ id }) => id === selected) ? selected : categories[0]?.id ?? "";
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
  if (!categories.some(({ id }) => id === category)) return;

  const detail = itemDetail.value.trim();
  const existing = items.find(({ id }) => id === editingId);
  if (editingId && !existing) return;

  if (existing) {
    Object.assign(existing, { name, category, detail });
  } else {
    items.push({ id: newId(), name, category, detail, checked: false });
    if (activeCategory !== "all") activeCategory = category;
  }

  saveState();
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
  saveState();
  itemDialog.close();
  render();
  restoreChecklistFocus(removed.id, position, ".item-edit");
  announce(`${removed.name} removido da lista.`);
}

function categoryItemCount(id) {
  return items.filter((item) => item.category === id).length;
}

function itemCountText(count) {
  return `${count} ${count === 1 ? "item" : "itens"}`;
}

function categoryAction(category, action, label, icon, onClick) {
  const button = element("button", "icon-button");
  button.type = "button";
  button.dataset.categoryAction = action;
  button.setAttribute("aria-label", `${label} categoria ${category.name}`);
  button.append(iconElement("span", "", icon));
  button.addEventListener("click", () => onClick(category));
  return button;
}

function renderCategoryManagerList() {
  const rows = categories.map((category) => {
    const { id, name } = category;
    const row = element("li", "category-manager-row");
    row.dataset.category = id;
    const copy = element("div", "category-manager-copy");
    copy.append(
      element("span", "category-manager-name", name),
      element("span", "category-manager-count", itemCountText(categoryItemCount(id))),
    );
    const actions = element("div", "category-manager-actions");
    actions.append(
      categoryAction(category, "edit", "Editar", "edit", openCategoryForm),
      categoryAction(category, "delete", "Excluir", "trash", openCategoryDeleteForm),
    );
    row.append(iconElement("span", "category-manager-icon group-icon", categoryIcon(id)), copy, actions);
    return row;
  });

  if (!rows.length) rows.push(element("li", "empty-state", "Nenhuma categoria criada."));
  categoryManagerList.replaceChildren(...rows);
}

function setCategoryView(view) {
  categoryOverview.hidden = view !== "overview";
  categoryForm.hidden = view !== "edit";
  categoryDeleteForm.hidden = view !== "delete";
}

function showCategoryOverview(id, action) {
  editingCategoryId = null;
  setCategoryView("overview");
  renderCategoryManagerList();

  if (!categoriesDialog.open) return;

  const row = [...categoryManagerList.querySelectorAll(".category-manager-row")]
    .find(({ dataset }) => dataset.category === id);
  const button = action && row?.querySelector(`[data-category-action="${action}"]`);
  (button || categoryNew).focus();
}

function announceCategory(message) {
  byId("category-dialog-status").textContent = message;
}

function openCategoryForm(category) {
  editingCategoryId = category?.id ?? null;
  byId("category-form-title").textContent = category ? "Editar categoria" : "Nova categoria";
  byId("category-save").textContent = category ? "Salvar alterações" : "Criar categoria";
  categoryName.setCustomValidity("");
  categoryName.value = category?.name ?? "";
  setCategoryView("edit");
  categoryName.focus();
}

function saveCategory(event) {
  event.preventDefault();

  const name = categoryName.value.trim();
  if (!name) {
    categoryName.setCustomValidity("Digite um nome para a categoria.");
    categoryName.reportValidity();
    return;
  }

  const normalizedName = name.toLocaleLowerCase("pt-BR").normalize();
  const duplicate = categories.some((category) =>
    category.id !== editingCategoryId && category.name.trim().toLocaleLowerCase("pt-BR").normalize() === normalizedName,
  );
  if (duplicate) {
    categoryName.setCustomValidity("Já existe uma categoria com esse nome.");
    categoryName.reportValidity();
    return;
  }

  const existing = categories.find(({ id }) => id === editingCategoryId);
  if (editingCategoryId && !existing) return;

  const category = existing ?? { id: `category-${newId()}`, name };
  category.name = name;
  if (!existing) categories.push(category);

  saveState();
  render();
  showCategoryOverview(category.id, "edit");
  announceCategory(existing ? `Categoria ${name} atualizada.` : `Categoria ${name} criada.`);
}

function openCategoryDeleteForm(category) {
  editingCategoryId = category.id;
  setCategoryView("delete");
  renderCategoryDeleteForm(category);
  if (categoryDestination.required) categoryDestination.focus();
  else byId("category-delete-cancel").focus();
}

function renderCategoryDeleteForm(category, selected = "") {
  const count = categoryItemCount(category.id);
  const alternatives = categories.filter(({ id }) => id !== category.id);
  const canMove = count > 0 && alternatives.length > 0;
  const label = byId("category-delete-message");
  byId("category-delete-title").textContent = `Excluir ${category.name}?`;
  if (canMove) {
    label.textContent = `Escolha para onde mover ${itemCountText(count)}. As marcações serão mantidas.`;
  } else if (count) {
    label.textContent = `Esta categoria contém ${itemCountText(count)}. Crie outra categoria para poder mover os itens e excluí-la.`;
  } else {
    label.textContent = "Esta categoria está vazia e será removida da lista.";
  }

  byId("category-destination-field").hidden = !canMove;
  categoryDestination.required = canMove;
  const placeholder = categoryOption({ id: "", name: "Selecione uma categoria" });
  placeholder.disabled = true;
  categoryDestination.replaceChildren(placeholder, ...alternatives.map(categoryOption));
  categoryDestination.value = canMove && alternatives.some(({ id }) => id === selected) ? selected : "";
  updateCategoryDeleteSubmit();
}

function updateCategoryDeleteSubmit() {
  const count = categoryItemCount(editingCategoryId);
  categoryDeleteSubmit.disabled = count > 0 && !categoryDestination.value;
}

function deleteCategory(event) {
  event.preventDefault();

  const category = categories.find(({ id }) => id === editingCategoryId);
  if (!category) return;

  const entries = items.filter((item) => item.category === category.id);
  const destination = categories.find(({ id }) => id !== category.id && id === categoryDestination.value);
  if (entries.length && !destination) return;

  for (const item of entries) item.category = destination.id;
  categories = categories.filter(({ id }) => id !== category.id);
  if (activeCategory === category.id) activeCategory = destination?.id ?? "all";

  saveState();
  render();
  showCategoryOverview(destination?.id, "edit");
  announceCategory(entries.length
    ? `Categoria ${category.name} excluída. ${itemCountText(entries.length)} na categoria ${destination.name}.`
    : `Categoria ${category.name} excluída.`);
}

function refreshCategoryDialog() {
  if (!categoriesDialog.open) return;

  if (!categoryOverview.hidden) {
    const focused = document.activeElement;
    const row = focused?.closest(".category-manager-row");
    if (row) showCategoryOverview(row.dataset.category, focused.dataset.categoryAction);
    else renderCategoryManagerList();
    return;
  }

  if (!editingCategoryId) return;

  const category = categories.find(({ id }) => id === editingCategoryId);
  if (category) {
    if (!categoryDeleteForm.hidden) renderCategoryDeleteForm(category, categoryDestination.value);
  } else {
    showCategoryOverview();
    announceCategory("Esta categoria já foi excluída em outra aba.");
  }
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
addItem.addEventListener("click", () => openItemDialog());
byId("item-cancel").addEventListener("click", () => itemDialog.close());
byId("item-close").addEventListener("click", () => itemDialog.close());
itemForm.addEventListener("submit", saveItem);
itemName.addEventListener("input", () => itemName.setCustomValidity(""));
itemDelete.addEventListener("click", deleteItem);

byId("manage-categories").addEventListener("click", () => {
  announceCategory("");
  showCategoryOverview();
  categoriesDialog.showModal();
  categoryNew.focus();
});
byId("categories-close").addEventListener("click", () => categoriesDialog.close());
categoryNew.addEventListener("click", () => openCategoryForm());
byId("category-form-cancel").addEventListener("click", () => showCategoryOverview(editingCategoryId, "edit"));
byId("category-delete-cancel").addEventListener("click", () => showCategoryOverview(editingCategoryId, "delete"));
categoryForm.addEventListener("submit", saveCategory);
categoryName.addEventListener("input", () => categoryName.setCustomValidity(""));
categoryDeleteForm.addEventListener("submit", deleteCategory);
categoryDestination.addEventListener("change", updateCategoryDeleteSubmit);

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

function refreshStateViews() {
  if (itemDialog.open) {
    if (!categories.length || (editingId && !items.some(({ id }) => id === editingId))) {
      itemDialog.close();
    } else {
      renderItemCategories(itemCategory.value);
    }
  }
  refreshCategoryDialog();
  if (reviewDialog.open) {
    const position = pendingItems().findIndex(({ id }) => id === reviewItemId);
    if (position >= 0) reviewIndex = position;
  }
  render();
}

window.addEventListener("storage", (event) => {
  if (sharedChecklist) return;
  if (event.storageArea !== localStorage) return;
  if (event.key === legacyStorageKey && localStorage.getItem(storageKey) !== null) return;
  if (event.key !== storageKey && event.key !== legacyStorageKey && event.key !== null) return;

  ({ categories, items } = loadState());
  refreshStateViews();
});

window.travelChecklist = Object.freeze({
  snapshot: () => structuredClone({ categories, items }),
  apply(snapshot) {
    if (!Array.isArray(snapshot?.categories) || !Array.isArray(snapshot?.items)) {
      throw new Error("A lista compartilhada está em um formato inválido.");
    }
    const restored = readState(JSON.stringify(snapshot));
    if (restored.categories.length !== snapshot.categories.length || restored.items.length !== snapshot.items.length) {
      throw new Error("A lista compartilhada contém categorias ou itens inválidos.");
    }
    ({ categories, items } = restored);
    saveState(false);
    refreshStateViews();
  },
  createId: newId,
});

render();
