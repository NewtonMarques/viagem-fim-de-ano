(() => {
  "use strict";

  const categoryFields = ["name"];
  const itemFields = ["name", "detail", "category", "checked"];

  function indexSnapshot(snapshot) {
    return {
      categories: new Map((snapshot?.categories ?? []).map((category) => [category.id, category])),
      items: new Map((snapshot?.items ?? []).map((item) => [item.id, item])),
    };
  }

  function mergeRecords(base, local, remote, fields, keepConcurrentEdits = false) {
    const merged = [];
    const order = new Set([...remote.keys(), ...local.keys()]);

    for (const id of order) {
      const before = base.get(id);
      const here = local.get(id);
      const there = remote.get(id);

      if (!before) {
        merged.push({ ...(here ?? there) });
      } else if (here && there) {
        const record = { ...there };
        for (const field of fields) {
          if (here[field] !== before[field]) record[field] = here[field];
        }
        merged.push(record);
      } else {
        const surviving = here ?? there;
        if (keepConcurrentEdits && fields.some((field) => surviving[field] !== before[field])) {
          merged.push({ ...surviving });
        }
      }
    }

    return merged;
  }

  function addOtherCategory(categories, knownIds, createId) {
    const existing = categories.find(({ name }) => name.trim().toLocaleLowerCase("pt-BR") === "outros");
    if (existing) return existing.id;

    const candidate = createId();
    let id = candidate;
    for (let suffix = 2; knownIds.has(id); suffix += 1) id = `${candidate}-${suffix}`;
    categories.push({ id, name: "Outros" });
    return id;
  }

  function mergeSnapshots(baseSnapshot, localSnapshot, remoteSnapshot, createId) {
    const base = indexSnapshot(baseSnapshot);
    const local = indexSnapshot(localSnapshot);
    const remote = indexSnapshot(remoteSnapshot);
    const categories = mergeRecords(base.categories, local.categories, remote.categories, categoryFields);
    const items = mergeRecords(base.items, local.items, remote.items, itemFields, true);
    const categoryIds = new Set(categories.map(({ id }) => id));
    let otherCategoryId;

    for (const item of items) {
      if (categoryIds.has(item.category)) continue;

      const originalAssignments = [local, remote, base].map((snapshot) => snapshot.items.get(item.id)?.category);
      const survivingAssignment = originalAssignments.find((category) => categoryIds.has(category));
      if (survivingAssignment !== undefined) {
        item.category = survivingAssignment;
      } else {
        if (otherCategoryId === undefined) {
          const knownIds = new Set(["all", ...base.categories.keys(), ...local.categories.keys(), ...remote.categories.keys()]);
          otherCategoryId = addOtherCategory(categories, knownIds, createId);
          categoryIds.add(otherCategoryId);
        }
        item.category = otherCategoryId;
      }
    }

    return { categories, items };
  }

  window.travelMergeSnapshots = mergeSnapshots;
})();
