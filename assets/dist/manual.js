(function () {
  "use strict";
  const $ = (id) => document.getElementById("manual-" + id),
    math = window.PPMManualMath,
    config = window.ppmManualConfig;
  if (!$("rows")) return;
  const products = new Map(),
    edits = new Map(),
    selected = new Set(),
    allSelectionIds = new Set();
  let visible = [],
    page = 1,
    pages = 0,
    brand = "",
    busy = false,
    loading = false,
    pending = [],
    reloadPending = null,
    sortField = "",
    sortOrder = "ASC";
  let draftId = 0,
    revision = 0,
    saved = "",
    saving = null,
    saveTimer = null,
    restoring = false;
  const headerRow = $("rows").closest("table").tHead.rows[0],
    currencyHead = document.createElement("th");
  currencyHead.textContent = "Para Birimi";
  headerRow.insertBefore(currencyHead, headerRow.children[4]);
  new MutationObserver(() => {
    [...$("rows").querySelectorAll("tr[data-id]")].forEach((tr) => {
      if (tr.querySelector("[data-currency-cell]")) return;
      const p = products.get(Number(tr.dataset.id)),
        td = document.createElement("td");
      td.dataset.currencyCell = "1";
      td.innerHTML = `<strong>${p?.currency || "TRY"}</strong>${p?.rate && p.currency !== "TRY" ? `<br><small>1 ${p.currency} = ${money(p.rate)} TL</small>` : ""}`;
      tr.insertBefore(td, tr.children[4]);
    });
  }).observe($("rows"), { childList: true });
  const escape = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const money = (v) =>
    v === ""
      ? "—"
      : Number(v).toLocaleString("tr-TR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 6,
        });
  const notice = (text, error = false) => {
    $("notice").textContent = text;
    $("notice").className = error ? "error" : "";
  };
  async function api(path, body) {
    if (!body && path.startsWith("products?")) {
      if ($("currency-filter")?.value)
        path += `&currency=${encodeURIComponent($("currency-filter").value)}`;
      if ($("category")?.value)
        path += `&category=${encodeURIComponent($("category").value)}`;
    }
    const url = new URL(config.restUrl, location.href);
    const route = url.searchParams.get("rest_route");
    if (route)
      url.searchParams.set(
        "rest_route",
        route.replace(/\/$/, "") + "/" + path.split("?")[0],
      );
    else
      url.pathname = url.pathname.replace(/\/$/, "") + "/" + path.split("?")[0];
    new URLSearchParams(path.split("?")[1] || "").forEach((v, k) =>
      url.searchParams.set(k, v),
    );
    const r = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        "X-WP-Nonce": config.nonce,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json();
    if (!r.ok || !data.success)
      throw Error(data.message || "İşlem tamamlanamadı.");
    return data.data;
  }
  function values(id) {
    const p = products.get(id),
      e = edits.get(id) || {};
    return {
      regular:
        e.regular === undefined || e.regular === ""
          ? Number(p.regular || 0)
          : math.parse(e.regular),
      sale: e.remove_sale
        ? 0
        : e.sale === undefined || e.sale === ""
          ? Number(p.sale || 0)
          : math.parse(e.sale),
    };
  }
  function discount(value) {
    if (value === "") return null;
    const result = math.parse(value);
    if (result === null || result < 0 || result > 100)
      throw Error("İndirim yüzdesi 0 ile 100 arasında olmalı.");
    return result;
  }
  function discountedSale(regular, percent) {
    return math.calculate(regular, percent, "decrease", $("round").value);
  }
  function changed(id) {
    try {
      const p = products.get(id),
        v = values(id);
      return (
        v.regular !== Number(p.regular || 0) || v.sale !== Number(p.sale || 0)
      );
    } catch {
      return true;
    }
  }
  function eligible(ids = visible) {
    return ids.filter((id) => {
      const p = products.get(id),
        f = $("filter").value,
        c = $("currency-filter").value;
      return (
        p &&
        (!c || p.currency === c) &&
        (f !== "changed" || changed(id)) &&
        (f !== "no-regular" || !Number(p.regular)) &&
        (f !== "no-sale" || !Number(p.sale))
      );
    });
  }
  function count() {
    const n = [...edits.keys()].filter(changed).length,
      ids = eligible().filter((id) => products.get(id).editable),
      allSelected =
        allSelectionIds.size > 0 &&
        [...allSelectionIds].every((id) => selected.has(id));
    $("count").textContent =
      `${selected.size} seçili · ${n} üründe değişiklik · ${config.currency}`;
    $("apply").disabled = busy || ![...selected].some(changed);
    $("select").disabled = busy || loading || allSelected || !ids.length;
    $("select-all").disabled = busy || loading || !brand;
    $("select-all").textContent = allSelected ? "Tümünü Kaldır" : "Tümünü Seç";
    $("calculate").disabled = busy || loading;
    $("select").textContent =
      ids.length && ids.every((id) => selected.has(id))
        ? "Sayfadakileri Kaldır"
        : "Sayfadakileri Seç";
  }
  function render() {
    const ids = eligible(),
      defaultDiscount = $("discount").value;
    tidyPreview();
    $("rows").innerHTML =
      ids
        .map((id) => {
          const p = products.get(id),
            e = edits.get(id) || {},
            discount = e.discount ?? defaultDiscount,
            published = String(p.published || "—|—").split("|"),
            currentSale =
              e.sale === undefined || e.sale === ""
                ? Number(p.sale || 0)
                : Number(e.sale || 0),
            removeDisabled = !p.editable || e.remove_sale || currentSale <= 0;
          return `<tr data-id="${id}"><td><input type="checkbox" data-select ${selected.has(id) ? "checked" : ""} ${p.editable ? "" : "disabled"} aria-label="${escape(p.sku || p.name)} seç"></td><td><img src="${escape(p.image)}" alt=""></td><td><button type="button" class="button-link preview-trigger">${escape(p.sku || "SKU yok")}</button></td><td class="manual-name"><button type="button" class="button-link preview-trigger">${escape(p.name)}</button></td><td>${money(p.regular)}</td><td>${money(p.sale)}</td><td><input type="text" inputmode="decimal" data-field="regular" value="${escape(e.regular ?? "")}" placeholder="${escape(p.regular || "0")}" aria-label="Yeni normal fiyat" ${p.editable ? "" : "disabled"} class="${e.regular !== undefined ? "edited" : ""}"></td><td><input type="text" inputmode="decimal" data-field="discount" value="${escape(discount)}" placeholder="—" aria-label="İndirim yüzdesi" ${p.editable ? "" : "disabled"} class="${e.discount !== undefined ? "edited" : ""}"></td><td><input type="text" inputmode="decimal" data-field="sale" value="${escape(e.remove_sale ? "0" : (e.sale ?? ""))}" placeholder="${escape(p.sale || "0")}" aria-label="Yeni indirimli fiyat" ${!p.editable || e.remove_sale ? "disabled" : ""} class="${e.sale !== undefined || e.remove_sale ? "edited" : ""}"></td><td class="manual-remove-sale"><input type="checkbox" data-remove ${e.remove_sale ? "checked" : ""} ${removeDisabled ? "disabled" : ""} aria-label="İndirimi kaldır" title="İndirimi kaldır"></td><td>${escape(p.updated || "—")}<br><button class="button" data-reset title="Bu üründeki değişiklikleri geri al" ${edits.has(id) ? "" : "disabled"}>↶ Geri al</button>${p.editable ? "" : "<small>Ürün türü, yetki veya zamanlanmış indirim nedeniyle ürün sayfasından düzenleyin.</small>"}</td><td>${escape(published[0])}<br>${escape(published.slice(1).join("|"))}</td></tr>`;
        })
        .join("") ||
      '<tr><td colspan="12">Bu görünümde ürün bulunamadı.</td></tr>';
    count();
    $("prev").disabled = page <= 1 || loading;
    $("next").disabled = page >= pages || loading;
  }
  async function load(next = 1) {
    if (busy) return;
    if (loading) {
      reloadPending = next;
      return;
    }
    const chosen = $("brand").value;
    if (!chosen) {
      notice("Marka seçin.", true);
      return;
    }
    loading = true;
    $("find").disabled = true;
    notice("Ürünler yükleniyor…");
    try {
      const perPage = $("per-page").value,
        sorting = sortField ? `&sort=${sortField}&order=${sortOrder}` : "",
        r = await api(
          `products?brand=${chosen}&page=${next}&per_page=${perPage}${sorting}&search=${encodeURIComponent($("search").value)}`,
        );
      if (chosen !== brand) {
        edits.clear();
        selected.clear();
        allSelectionIds.clear();
        products.clear();
      }
      brand = chosen;
      page = next;
      pages = r.pages;
      visible = r.items.map((p) => p.id);
      r.items.forEach((p) => {
        if (!edits.has(p.id)) products.set(p.id, p);
      });
      $("page").textContent =
        `Sayfa ${page} / ${Math.max(1, pages)} · ${r.total} ürün`;
      ["sku", "name", "published"].forEach((field) => {
        $(`sort-${field}-icon`).textContent =
          sortField === field ? (sortOrder === "ASC" ? "↑" : "↓") : "↕";
      });
      notice("");
    } catch (e) {
      notice(e.message, true);
    } finally {
      loading = false;
      $("find").disabled = false;
      render();
      if (reloadPending !== null) {
        const queuedPage = reloadPending;
        reloadPending = null;
        load(queuedPage);
      }
    }
  }
  $("find").onclick = () => load();
  $("brand").onchange = () => load();
  $("search").onkeydown = (e) => {
    if (e.key === "Enter") load();
  };
  $("prev").onclick = () => load(page - 1);
  $("next").onclick = () => load(page + 1);
  $("filter").onchange = render;
  $("currency-filter").onchange = () => load(1);
  $("category").onchange = () => load(1);
  $("per-page").onchange = () => load(1);
  $("rows").addEventListener("input", (e) => {
    if (!e.target.dataset.field) return;
    const tr = e.target.closest("tr"),
      id = Number(tr.dataset.id),
      edit = edits.get(id) || {},
      field = e.target.dataset.field;
    try {
      edit[field] = e.target.value;
      if (field === "discount") {
        const rate = discount(e.target.value);
        if (rate === null) delete edit.discount;
        else {
          edit.discount = String(rate);
          edit.sale = String(discountedSale(values(id).regular, rate));
          edit.remove_sale = false;
          const sale = tr.querySelector('[data-field="sale"]'),
            remove = tr.querySelector("[data-remove]");
          sale.value = edit.sale;
          sale.disabled = false;
          sale.classList.add("edited");
          remove.checked = false;
          remove.disabled = Number(edit.sale) <= 0;
        }
      }
      edits.set(id, edit);
      selected.add(id);
      e.target.classList.remove("invalid");
      e.target.classList.add("edited");
      tr.querySelector("[data-select]").checked = true;
      tr.querySelector("[data-reset]").disabled = false;
      count();
    } catch (error) {
      e.target.classList.add("invalid");
      notice(error.message, true);
    }
  });
  $("rows").addEventListener("change", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (!tr) return;
    const id = Number(tr.dataset.id);
    if (e.target.hasAttribute("data-select")) {
      e.target.checked ? selected.add(id) : selected.delete(id);
      count();
    }
    if (e.target.hasAttribute("data-remove") && e.target.checked) {
      edits.set(id, { ...edits.get(id), remove_sale: true });
      selected.add(id);
      render();
    }
  });
  $("rows").addEventListener("click", (e) => {
    if (e.target.hasAttribute("data-reset")) {
      const id = Number(e.target.closest("tr").dataset.id);
      edits.delete(id);
      selected.delete(id);
      render();
    }
  });
  $("select").onclick = () => {
    const ids = eligible().filter((id) => products.get(id).editable),
      remove = ids.every((id) => selected.has(id));
    ids.forEach((id) => (remove ? selected.delete(id) : selected.add(id)));
    render();
  };
  $("select-all").onclick = async () => {
    if (!brand || loading || busy) return;
    const allSelected =
      allSelectionIds.size > 0 &&
      [...allSelectionIds].every((id) => selected.has(id));
    if (allSelected) {
      allSelectionIds.forEach((id) => selected.delete(id));
      allSelectionIds.clear();
      notice("Listedeki ürünlerin seçimi kaldırıldı.");
      render();
      return;
    }
    loading = true;
    render();
    notice("Listedeki tüm ürünler seçiliyor…");
    try {
      const search = encodeURIComponent($("search").value),
        first = await api(
          `products?brand=${brand}&page=1&per_page=500&search=${search}`,
        ),
        all = [...first.items];
      for (let current = 2; current <= first.pages; current++) {
        notice(`Listedeki tüm ürünler seçiliyor… ${current} / ${first.pages}`);
        const r = await api(
          `products?brand=${brand}&page=${current}&per_page=500&search=${search}`,
        );
        all.push(...r.items);
      }
      all.forEach((p) => {
        if (!edits.has(p.id)) products.set(p.id, p);
      });
      allSelectionIds.clear();
      eligible(all.map((p) => p.id))
        .filter((id) => products.get(id).editable)
        .forEach((id) => {
          selected.add(id);
          allSelectionIds.add(id);
        });
      notice(
        `${selected.size} ürün seçildi. Fiyat işlemini belirleyip hesaplayabilirsiniz.`,
      );
    } catch (e) {
      notice(e.message, true);
    } finally {
      loading = false;
      render();
    }
  };
  function sortBy(field) {
    sortOrder = sortField === field && sortOrder === "ASC" ? "DESC" : "ASC";
    sortField = field;
    load(1);
  }
  ["sku", "name", "published"].forEach(
    (field) => ($(`sort-${field}`).onclick = () => sortBy(field)),
  );
  $("calculate").onclick = () => {
    try {
      if (!selected.size) throw Error("Önce ürün seçin.");
      const percent = Number($("percent").value);
      if ($("percent").value === "") throw Error("Yüzde girin.");
      const topDiscount = discount($("discount").value),
        target = $("target").value,
        calculated = new Map();
      selected.forEach((id) => {
        const p = products.get(id),
          edit = { ...edits.get(id) };
        if (target === "both" || target === "regular")
          edit.regular = String(
            math.calculate(
              Number(p.regular || 0),
              percent,
              $("direction").value,
              $("round").value,
            ),
          );
        const newRegular =
          edit.regular === undefined || edit.regular === ""
            ? Number(p.regular || 0)
            : math.parse(edit.regular);
        const rate =
          edit.discount === undefined ? topDiscount : discount(edit.discount);
        if (rate !== null) {
          edit.discount = String(rate);
          edit.sale = String(discountedSale(newRegular, rate));
          edit.remove_sale = false;
        } else if ((target === "both" || target === "sale") && Number(p.sale)) {
          edit.sale = String(
            math.calculate(
              Number(p.sale),
              percent,
              $("direction").value,
              $("round").value,
            ),
          );
          edit.remove_sale = false;
        }
        calculated.set(id, edit);
      });
      calculated.forEach((e, id) => edits.set(id, e));
      render();
      notice(
        "Yeni fiyatlar hesaplandı. İnceleyip güncelleme onayı verebilirsiniz.",
      );
    } catch (e) {
      notice(e.message, true);
    }
  };
  $("apply").onclick = () => {
    try {
      pending = [...selected].filter(changed).map((id) => {
        const p = products.get(id),
          e = edits.get(id),
          v = values(id);
        if (v.sale > 0 && v.sale >= v.regular)
          throw Error(
            `${p.sku || p.name}: İndirimli fiyat normal fiyattan düşük olmalı.`,
          );
        return {
          id,
          snapshot: p.snapshot,
          regular: e.regular === "" ? undefined : e.regular,
          sale: e.sale === "" ? undefined : e.sale,
          remove_sale: !!e.remove_sale,
        };
      });
      if (!pending.length) throw Error("Güncellenecek değişiklik seçilmedi.");
      const noSale = pending.filter(
        (x) => values(x.id).regular > 0 && !values(x.id).sale,
      ).length;
      $("summary").textContent =
        `${pending.length} ürünün seçili fiyat değişiklikleri uygulanacak.${noSale ? ` ${noSale} ürün indirimli fiyat olmadan kaydedilecek.` : ""}`;
      $("confirm").showModal();
    } catch (e) {
      notice(e.message, true);
    }
  };
  $("cancel").onclick = () => $("confirm").close();
  $("progress").addEventListener("cancel", (e) => e.preventDefault());
  $("confirm-apply").onclick = async () => {
    if (busy) return;
    busy = true;
    $("confirm").close();
    $("progress").showModal();
    $("bar").max = pending.length;
    $("bar").value = 0;
    let done = 0;
    try {
      for (let i = 0; i < pending.length; i += 20) {
        $("progress-text").textContent =
          `${done} / ${pending.length} ürün kaydedildi`;
        const r = await api("apply", {
          brand: Number(brand),
          confirmed: true,
          items: pending.slice(i, i + 20),
        });
        r.items.forEach((p) => {
          products.set(p.id, p);
          edits.delete(p.id);
          selected.delete(p.id);
        });
        done += r.count;
        $("bar").value = done;
      }
      notice(`${done} ürün güncellendi. Güncelleme Geçmişi’ne kaydedildi.`);
    } catch (e) {
      notice(
        `${done} ürün kaydedildi. İşlem durdu: ${e.message} Kalan ürünler ekranda korunuyor. Bağlantı hatasıysa tekrar uygulamadan önce geçmişi kontrol edin.`,
        true,
      );
    } finally {
      busy = false;
      $("progress").close();
      render();
    }
  };
  $("change-currency").onclick = () => {
    try {
      const ids = [...selected].filter((id) => products.get(id)?.editable),
        target = $("currency-target").value,
        convert = ids.filter((id) => products.get(id).currency !== target);
      if (!ids.length) throw Error("Önce ürün seçin.");
      if (!convert.length)
        throw Error(`Seçili ürünler zaten ${target} para biriminde.`);
      $("currency-confirm-text").textContent =
        `${convert.length} seçili ürün ${target} para birimine dönüştürülecek.`;
      $("currency-confirm").showModal();
    } catch (e) {
      notice(e.message, true);
    }
  };
  $("currency-cancel").onclick = () => $("currency-confirm").close();
  $("currency-confirm-apply").onclick = async () => {
    if (busy) return;
    const target = $("currency-target").value,
      items = [...selected]
        .filter(
          (id) =>
            products.get(id)?.editable && products.get(id).currency !== target,
        )
        .map((id) => ({ id, snapshot: products.get(id).snapshot }));
    busy = true;
    $("currency-confirm").close();
    $("progress").showModal();
    $("bar").max = items.length;
    $("bar").value = 0;
    let done = 0;
    try {
      for (let i = 0; i < items.length; i += 20) {
        $("progress-text").textContent =
          `${done} / ${items.length} ürün dönüştürüldü`;
        const r = await api("currency", {
          brand: Number(brand),
          target,
          confirmed: true,
          items: items.slice(i, i + 20),
        });
        r.items.forEach((p) => {
          products.set(p.id, p);
          edits.delete(p.id);
          selected.delete(p.id);
          allSelectionIds.delete(p.id);
        });
        done += r.count;
        $("bar").value = done;
      }
      notice(
        `${done} ürünün kaynak para birimi ${target} olarak değiştirildi; TL karşılığı korundu.`,
      );
    } catch (e) {
      notice(`${done} ürün dönüştürüldü. İşlem durdu: ${e.message}`, true);
    } finally {
      busy = false;
      $("progress").close();
      render();
    }
  };
  function tidyPreview() {
    if ($("preview").open) $("preview").close();
  }
  function preview(e) {
    const trigger = e.target.closest(".preview-trigger");
    if (!trigger || busy || $("confirm").open) return;
    const id = Number(trigger.closest("tr").dataset.id),
      p = products.get(id);
    $("preview-content").innerHTML =
      `<img src="${escape(p.image)}" alt=""><h3>${escape(p.name)}</h3><p>${escape(p.sku)}</p><p>Normal: ${money(p.regular)} · İndirimli: ${money(p.sale)} ${escape(config.currency)}</p><p>${escape(p.description)}</p><a href="${escape(p.url)}" target="_blank" rel="noopener">Ürün sayfasını aç</a>`;
    if (!$("preview").open) $("preview").showModal();
  }
  $("rows").addEventListener("click", preview);
  $("preview-close").onclick = tidyPreview;
  $("preview").addEventListener("click", (e) => {
    if (e.target === $("preview")) tidyPreview();
  });
  function state() {
    return {
      brand,
      edits: [...edits],
      selected: [...selected],
      allSelectionIds: [...allSelectionIds],
      products: [...products].filter(
        ([id]) => edits.has(id) || selected.has(id),
      ),
      page,
      sortField,
      sortOrder,
      controls: Object.fromEntries(
        [
          "search",
          "filter",
          "currency-filter",
          "category",
          "per-page",
          "target",
          "direction",
          "percent",
          "discount",
          "round",
          "currency-target",
        ].map((k) => [k, $(k).value]),
      ),
    };
  }
  function dirty() {
    return (
      brand && (draftId || edits.size) && JSON.stringify(state()) !== saved
    );
  }
  async function saveDraft() {
    clearTimeout(saveTimer);
    if (saving) {
      await saving;
      return saveDraft();
    }
    if (restoring || !dirty()) return;
    const snapshot = JSON.stringify(state());
    $("save-status").textContent = "Kaydediliyor…";
    saving = api("draft", {
      action: "save",
      id: draftId,
      revision,
      state: JSON.parse(snapshot),
    })
      .then((r) => {
        draftId = r.id;
        revision = r.revision;
        saved = snapshot;
        const url = new URL(location.href);
        url.searchParams.set("session_id", draftId);
        history.replaceState(null, "", url);
        $("save-status").textContent =
          `Taslak #${draftId} kaydedildi. Canlı fiyatlar değiştirilmedi.`;
      })
      .catch((e) => {
        $("save-status").textContent = "Kaydedilemedi: " + e.message;
        throw e;
      })
      .finally(() => {
        saving = null;
      });
    await saving;
    if (dirty()) await saveDraft();
  }
  function scheduleSave() {
    if (restoring || busy || loading || !dirty()) return;
    clearTimeout(saveTimer);
    $("save-status").textContent = "Kaydedilmemiş değişiklikler var…";
    saveTimer = setTimeout(() => saveDraft().catch(() => {}), 700);
  }
  const originalCount = count;
  count = function () {
    originalCount();
    scheduleSave();
  };
  async function restore(id) {
    restoring = true;
    try {
      const r = await api("draft", { action: "get", id });
      draftId = r.id;
      revision = r.revision;
      const s = r.state;
      brand = String(s.brand);
      sortField = ["sku", "name", "published"].includes(s.sortField)
        ? s.sortField
        : "";
      sortOrder = ["ASC", "DESC"].includes(s.sortOrder) ? s.sortOrder : "ASC";
      $("brand").value = brand;
      edits.clear();
      selected.clear();
      allSelectionIds.clear();
      products.clear();
      s.products.forEach(([id, p]) => products.set(id, p));
      s.edits.forEach(([id, e]) => edits.set(id, e));
      s.selected.forEach((id) => selected.add(id));
      (s.allSelectionIds || []).forEach((id) => allSelectionIds.add(id));
      Object.entries(s.controls || {}).forEach(([k, v]) => {
        if (
          [
            "search",
            "filter",
            "currency-filter",
            "category",
            "per-page",
            "target",
            "direction",
            "percent",
            "discount",
            "round",
            "currency-target",
          ].includes(k)
        )
          if ($(k)) $(k).value = v;
      });
      await load(s.page || 1);
      saved = JSON.stringify(state());
      $("save-status").textContent =
        `Taslak #${draftId} açıldı. Uygulamada canlı fiyat değişiklikleri kontrol edilir.`;
    } finally {
      restoring = false;
    }
  }
  function chooseDraft(session) {
    $("draft-name").textContent =
      session.display_name || session.source_filename || "—";
    $("draft-date").textContent = session.display_date || "—";
    return new Promise((resolve) => {
      const dialog = $("draft-choice"),
        finish = (choice) => {
          dialog.close();
          resolve(choice);
        };
      $("draft-resume").onclick = () => finish("resume");
      $("draft-new").onclick = () => finish("new");
      dialog.oncancel = (e) => {
        e.preventDefault();
        finish("cancel");
      };
      dialog.showModal();
    });
  }
  $("brand").addEventListener(
    "change",
    async (e) => {
      e.stopImmediatePropagation();
      const chosen = $("brand").value;
      if (chosen === brand) return;
      try {
        await saveDraft();
        if (!chosen) {
          $("brand").value = brand;
          return;
        }
        const r = await api("draft", { action: "find", brand: Number(chosen) });
        if (r.sessions.length) {
          const choice = await chooseDraft(r.sessions[0]);
          if (choice === "resume") {
            await restore(r.sessions[0].id);
            return;
          }
          if (choice === "cancel") {
            $("brand").value = brand;
            return;
          }
        }
        draftId = 0;
        revision = 0;
        saved = "";
        edits.clear();
        selected.clear();
        allSelectionIds.clear();
        products.clear();
        const url = new URL(location.href);
        url.searchParams.delete("session_id");
        history.replaceState(null, "", url);
        await load();
        $("save-status").textContent =
          "İlk değişiklikte otomatik taslak oluşturulur.";
      } catch (e) {
        notice(e.message, true);
        $("brand").value = brand;
      }
    },
    true,
  );
  $("save-exit").onclick = async () => {
    try {
      await saveDraft();
      const url = new URL(location.href);
      url.searchParams.set("page", "ppm-sessions");
      url.searchParams.delete("session_id");
      location.href = url.href;
    } catch (e) {
      notice(e.message, true);
    }
  };
  // Save the working copy before allowing the final price confirmation to proceed.
  const applyClick = $("apply").onclick;
  $("apply").onclick = async () => {
    try {
      await saveDraft();
      applyClick();
    } catch (e) {
      notice(e.message, true);
    }
  };
  [
    "search",
    "filter",
    "currency-filter",
    "category",
    "per-page",
    "target",
    "direction",
    "percent",
    "round",
    "currency-target",
  ].forEach((k) => $(k).addEventListener("change", scheduleSave));
  $("discount").addEventListener("input", () => {
    try {
      discount($("discount").value);
      $("discount").classList.remove("invalid");
      render();
      scheduleSave();
    } catch (e) {
      $("discount").classList.add("invalid");
      notice(e.message, true);
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (busy || saving || dirty()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  render();
  const resume = Number(new URL(location.href).searchParams.get("session_id"));
  if (resume) restore(resume).catch((e) => notice(e.message, true));
})();
