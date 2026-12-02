(() => {
  'use strict';

  const STORE_KEY = 'barbuch-db-v1';
  const THEME_KEY = 'barbuch-theme-v1';
  let db = null;
  let newIngredientAlcoholic = false;
  /** Aktuell gefilterte/sortierte Rezepte (für Detail-Navigation). */
  let visibleRecipes = [];
  let currentDetailId = null;
  let detailAnimating = false;
  const detailSwipe = { active: false, startX: 0, startY: 0, dx: 0, dy: 0, pointerId: null };

  const $ = (selector) => document.querySelector(selector);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
  const byId = (items, id) => items.find((item) => String(item._id) === String(id));
  const activeIngredients = () => db.ingredients.filter((ingredient) => String(ingredient.deleted || '0') !== '1');
  const linksFor = (id) => db.recipesToIngredients.filter((link) => String(link.id_recipe) === String(id));
  const categoryName = (id) => byId(db.category, id)?.title || 'Ohne Kategorie';
  const glassName = (id) => byId(db.glasses, id)?.title || '';
  const unitName = (id) => byId(db.units, id)?.title || '';

  function ingredientColor(ingredient) {
    const color = String(ingredient?.color || '');
    return /^#[0-9a-f]{6}$/i.test(color) ? color : '#E3FFFC';
  }

  function cocktailGlassIcon(alcoholic) {
    return alcoholic
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 4h17L12 13.2 3.5 4Z" fill="#E85D4C" stroke="#B9473A" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 13.2v6.2M8.5 20h7" fill="none" stroke="#B9473A" stroke-width="1.5" stroke-linecap="round"/><circle cx="16.8" cy="6.3" r="1.2" fill="#F3C96A"/><path d="m15.6 5.8 2.2 1" stroke="#628B55" stroke-width="1.2" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 4h17L12 13.2 3.5 4Z" fill="#B8BFBC" stroke="#8E9894" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 13.2v6.2M8.5 20h7" fill="none" stroke="#8E9894" stroke-width="1.5" stroke-linecap="round"/></svg>';
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('theme-dark', isDark);
    if ($('#themeToggle')) {
      $('#themeToggle').setAttribute('aria-pressed', String(isDark));
      $('#themeToggleLabel').textContent = isDark
        ? 'Zum hellen Theme wechseln'
        : 'Zum dunklen Theme wechseln';
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch (error) {
      // Lokaler Speicher ist optional.
    }
  }

  function nextId(items) {
    return String(Math.max(0, ...items.map((item) => Number(item._id) || 0)) + 1);
  }

  function persist() {
    if (!db) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(db));
      $('#saveStatus').textContent = 'Lokal gespeichert';
    } catch (error) {
      $('#saveStatus').textContent = 'Nicht lokal speicherbar – bitte exportieren';
    }
  }

  function selectedChecks(container) {
    return [...container.querySelectorAll('input[type="checkbox"]:checked')]
      .map((input) => input.value);
  }

  function setDatabase(data) {
    if (!data || !Array.isArray(data.recipes) || !Array.isArray(data.ingredients) || !Array.isArray(data.recipesToIngredients)) {
      throw Error('Die Datei enthält keine erwarteten Rezept- und Zutatenlisten.');
    }

    db = data;
    for (const key of ['category', 'glasses', 'units', 'recipesToSets']) {
      if (!Array.isArray(db[key])) db[key] = [];
    }

    $('#welcome').style.display = 'none';
    $('#recipeArea').style.display = 'block';
    $('#exportBtn').disabled = $('#newRecipeBtn').disabled = $('#ingredientsToggle').disabled = $('#filtersToggle').disabled = false;
    populateFilters();
    applyUrlFilters();
    render();
    persist();
  }

  function populateFilters() {
    const element = $('#categoryFilter');
    const selected = selectedChecks(element);
    element.innerHTML = db.category.map((category) => `
      <label class="filter-check" for="category-${esc(category._id)}">
        <input type="checkbox" id="category-${esc(category._id)}" value="${esc(category._id)}">
        <span>${esc(category.title)}</span>
      </label>
    `).join('');
    for (const input of element.querySelectorAll('input')) {
      input.checked = selected.includes(input.value);
    }
  }

  // Filter per URL vorbelegen, z. B. ?availability=complete&category=3.
  // Mehrere Werte sind wiederholbar oder kommasepariert.
  function applyUrlFilters() {
    const params = new URLSearchParams(window.location.search);
    const filterMap = {
      availability: 'availabilityFilter',
      rating: 'ratingFilter',
      category: 'categoryFilter',
      taste: 'tasteFilter',
      alcohol: 'alcoholFilter',
      consistency: 'consistencyFilter'
    };

    for (const [param, filterId] of Object.entries(filterMap)) {
      if (!params.has(param)) continue;

      const values = params.getAll(param)
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean);
      const selectedValues = new Set(values);

      document.querySelectorAll(`#${filterId} input[type="checkbox"]`).forEach((input) => {
        input.checked = selectedValues.has(input.value);
      });
    }
  }

  function owned(id) {
    return String(byId(db.ingredients, id)?.available || '0') === '1';
  }

  function recipeState(recipe) {
    const links = linksFor(recipe._id);
    if (!links.length) return { complete: false, total: 0, owned: 0, links };
    const valid = links.filter((link) => byId(db.ingredients, link.id_ingredient));
    const ownedCount = valid.filter((link) => owned(link.id_ingredient)).length;
    return {
      complete: valid.length > 0 && ownedCount === valid.length,
      total: valid.length,
      owned: ownedCount,
      links
    };
  }

  function renderIngredients() {
    if (!db) return;

    const query = $('#ingredientSearch').value.trim().toLocaleLowerCase('de');
    const list = activeIngredients()
      .filter((ingredient) => ingredient.title.toLocaleLowerCase('de').includes(query))
      .sort((a, b) => a.title.localeCompare(b.title, 'de'));

    $('#ownedCount').textContent = `${activeIngredients().filter((ingredient) => owned(ingredient._id)).length} / ${activeIngredients().length}`;
    $('#ingredientList').innerHTML = list.length
      ? list.map((ingredient) => {
        const color = ingredientColor(ingredient);
        const alcoholic = String(ingredient.alcoholic) === '1';
        const label = alcoholic
          ? 'Alkoholisch – anklicken, um als nicht alkoholisch zu markieren'
          : 'Nicht alkoholisch – anklicken, um als alkoholisch zu markieren';

        return `<div class="ingredient">
          <input type="checkbox" id="owned-${esc(ingredient._id)}" data-own="${esc(ingredient._id)}" ${owned(ingredient._id) ? 'checked' : ''}>
          <input class="ingredient-color-dot" type="color" data-color-input="${esc(ingredient._id)}" value="${esc(color)}" title="Farbe von ${esc(ingredient.title)} ändern" aria-label="Farbe von ${esc(ingredient.title)} ändern">
          <button type="button" class="ingredient-alcohol-toggle" data-alcohol-toggle="${esc(ingredient._id)}" title="${label}" aria-label="${label}">${cocktailGlassIcon(alcoholic)}</button>
          <label class="ingredient-name" for="owned-${esc(ingredient._id)}"><span>${esc(ingredient.title)}</span></label>
          <button class="icon-btn" type="button" data-delete-ingredient="${esc(ingredient._id)}" title="Zutat löschen" aria-label="${esc(ingredient.title)} löschen">×</button>
        </div>`;
      }).join('')
      : '<p class="muted-small">Keine passenden Zutaten.</p>';
  }

  function renderRecipes() {
    if (!db) return;

    const query = $('#recipeSearch').value.trim().toLocaleLowerCase('de');
    const categories = selectedChecks($('#categoryFilter'));
    const tastes = selectedChecks($('#tasteFilter'));
    const alcohols = selectedChecks($('#alcoholFilter'));
    const consistencies = selectedChecks($('#consistencyFilter'));
    const availability = selectedChecks($('#availabilityFilter'));
    const ratings = selectedChecks($('#ratingFilter'));

    let recipes = db.recipes.filter((recipe) => {
      const state = recipeState(recipe);
      if (categories.length && !categories.includes(String(recipe.category))
        || tastes.length && !tastes.includes(String(recipe.basic_taste ?? 0))
        || alcohols.length && !alcohols.includes(String(recipe.alcohol_strength ?? 0))
        || consistencies.length && !consistencies.includes(String(recipe.consistency ?? 0))) {
        return false;
      }
      if (availability.length && !availability.some((value) => value === 'complete' ? state.complete : !state.complete)) {
        return false;
      }
      if (ratings.length && !ratings.some((value) => Number(recipe.rating || 0) >= Number(value))) {
        return false;
      }
      if (query) {
        const ingredients = state.links
          .map((link) => byId(db.ingredients, link.id_ingredient)?.title || '')
          .join(' ')
          .toLocaleLowerCase('de');
        const text = `${recipe.title} ${recipe.description || ''} ${categoryName(recipe.category)} ${glassName(recipe.glass)} ${ingredients}`
          .toLocaleLowerCase('de');
        if (!text.includes(query)) return false;
      }
      return true;
    });

    recipes.sort((a, b) => a.title.localeCompare(b.title, 'de'));
    visibleRecipes = recipes;
    $('#resultLine').textContent = `${recipes.length} ${recipes.length === 1 ? 'Rezept' : 'Rezepte'}${availability.length === 1 && availability[0] === 'complete' ? ' · alle Zutaten vorhanden' : ''}`;

    $('#recipeGrid').innerHTML = recipes.length
      ? recipes.map((recipe) => {
        const state = recipeState(recipe);
        const ingredients = state.links
          .map((link) => ({ item: byId(db.ingredients, link.id_ingredient), link }))
          .filter((entry) => entry.item);
        const rating = Number(recipe.rating || 0);
        const ingredientsHtml = ingredients.length
          ? ingredients.slice(0, 5).map(({ item, link }) => `
              <span class="${owned(item._id) ? 'owned' : 'missing'}">${esc(item.title)}</span>
              ${link.amount != null ? ` <small>${esc(link.amount)} ${esc(unitName(link.unit))}</small>` : ''}
            `).join(' · ') + (ingredients.length > 5 ? ` <span>+${ingredients.length - 5}</span>` : '')
          : '<span class="missing">Noch keine Zutaten erfasst</span>';

        return `<article class="panel recipe ${state.complete ? 'complete' : ''}" data-open-detail="${esc(recipe._id)}" tabindex="0" role="button" aria-label="${esc(recipe.title)} anzeigen">
          <div class="recipe-top">
            <h3>${esc(recipe.title)}</h3>
            <span class="tag ${state.complete ? 'ready' : ''}">${state.complete ? `✓ ${esc(categoryName(recipe.category))}` : esc(categoryName(recipe.category))}</span>
          </div>
          <div class="recipe-meta">
            <span>${esc(categoryName(recipe.category))}${glassName(recipe.glass) ? ` · ${esc(glassName(recipe.glass))}` : ''}</span>
            ${rating ? `<span class="recipe-rating">★ ${rating.toFixed(1)}</span>` : '<span></span>'}
          </div>
          <div class="recipe-ings">${ingredientsHtml}</div>
          <div class="recipe-foot">
            <span class="availability">${state.total ? `${state.owned} von ${state.total} Zutaten da` : 'Keine Zutaten'}</span>
            <button class="edit-link" type="button" data-edit-recipe="${esc(recipe._id)}">Bearbeiten →</button>
          </div>
        </article>`;
      }).join('')
      : '<div class="panel empty"><strong>Nichts gefunden</strong>Ändere die Suche oder Filter – oder lege ein neues Rezept an.</div>';
  }

  function render() {
    renderIngredients();
    renderRecipes();
    if (currentDetailId && $('#detailModal') && $('#detailModal').classList.contains('open')) {
      if (!visibleRecipes.some((recipe) => String(recipe._id) === String(currentDetailId))) {
        closeDetail();
      } else {
        updateDetailNav();
      }
    }
  }

  function unitOptions(selected) {
    return db.units.map((unit) => `<option value="${esc(unit._id)}" ${String(unit._id) === String(selected) ? 'selected' : ''}>${esc(unit.title)}</option>`).join('');
  }

  function ingredientOptions(selected) {
    return '<option value="">Zutat auswählen</option>' + activeIngredients()
      .slice()
      .sort((a, b) => a.title.localeCompare(b.title, 'de'))
      .map((ingredient) => `<option value="${esc(ingredient._id)}" ${String(ingredient._id) === String(selected) ? 'selected' : ''}>${esc(ingredient.title)}</option>`)
      .join('');
  }

  function addIngredientRow(id = '', amount = '', unit = '1') {
    const row = document.createElement('div');
    row.className = 'ing-row';
    row.innerHTML = `
      <select class="row-ingredient" aria-label="Zutat">${ingredientOptions(id)}</select>
      <input class="row-amount" type="number" min="0" step="any" value="${esc(amount)}" placeholder="Menge" aria-label="Menge">
      <select class="row-unit" aria-label="Einheit">${unitOptions(unit)}</select>
      <button class="icon-btn remove-row" type="button" aria-label="Zutatenzeile entfernen">×</button>
    `;
    $('#recipeIngredientRows').append(row);
  }

  function methodFor(description) {
    const text = (description || '').toLowerCase();
    if (/muddl|zerreib|zerstoß|zerdrücken/.test(text)) return 'Muddle';
    if (/shaken|schütteln|shake/.test(text)) return 'Shake';
    if (/rühren|verrühren|vermischen|stir|gerührt/.test(text)) return 'Stir';
    if (/blend|mixen|pürier/.test(text)) return 'Blend';
    if (/build|direkt im glas|ins glas/.test(text)) return 'Build';
    return null;
  }

  function glassSvg(glass, layers) {
    // Standardglas: gerade Öffnung und Flüssigkeit mit kleinem Abstand darunter.
    let shape = '<path d="M45 40 H115 V185 Q115 190 110 190 H50 Q45 190 45 185 Z"/>';
    let clipShape = '<path d="M45 48 H115 V185 Q115 190 110 190 H50 Q45 190 45 185 Z"/>';
    let fillTop = 48;
    let fillBottom = 188;

    if (String(glass) === '1') {
      clipShape = '<path d="M42 23 Q80 15 118 23 L117 207 Q117 215 110 218 L50 218 Q43 215 43 207 Z"/>';
      shape = '<path d="M125 15 L123 210 Q123 224 113 228 L47 228 Q37 224 37 210 L35 15"/><path d="M35 15 H125"/><path d="M38 207 Q80 219 122 207"/>';
      fillTop = 26;
      fillBottom = 218;
    } else if (String(glass) === '2') {
      clipShape = '<path d="M15 30 Q80 21 145 30 C136 50 119 72 103 93 C94 105 88 118 80 126 C72 118 66 105 57 93 C41 72 24 50 15 30 Z"/>';
      shape = '<path d="M152 22 C139 52 115 82 96 108 C89 117 84 124 82 129 L82 197 C82 207 89 211 104 214 C123 217 137 221 143 226 Q80 234 17 226 C23 221 37 217 56 214 C71 211 78 207 78 197 L78 129 C76 124 71 117 64 108 C45 82 21 52 8 22"/><path d="M8 22 H152"/>';
      fillTop = 30;
      fillBottom = 126;
    } else if (String(glass) === '3') {
      clipShape = '<path d="M19 28 Q80 20 141 28 L139 183 Q138 198 126 203 Q80 211 34 203 Q22 198 21 183 Z"/>';
      shape = '<path d="M148 20 L146 188 Q145 207 131 214 L29 214 Q15 207 14 188 L12 20"/><path d="M12 20 H148"/><path d="M16 187 Q80 202 144 187"/>';
      fillTop = 28;
      fillBottom = 202;
    } else if (String(glass) === '4') {
      clipShape = '<path d="M53 23 Q80 16 107 23 C111 53 113 92 111 122 C109 151 97 170 84 180 L84 185 L76 185 L76 180 C63 170 51 151 49 122 C47 92 49 53 53 23 Z"/>';
      shape = '<path d="M113 15 C118 48 119 88 117 119 C115 151 101 171 85 182 C83 185 82 190 82 198 L82 211 C82 220 88 224 105 228 C123 232 137 236 146 241 Q80 251 14 241 C23 236 37 232 55 228 C72 224 78 220 78 211 L78 198 C78 190 77 185 75 182 C59 171 45 151 43 119 C41 88 42 48 47 15"/><path d="M47 15 H113"/><ellipse cx="80" cy="241" rx="66" ry="10"/>';
      fillTop = 23;
      fillBottom = 178;
    } else if (String(glass) === '7') {
      clipShape = '<path d="M22 27 Q80 17 138 27 C131 50 118 67 111 85 C104 103 103 119 112 135 C122 152 133 162 126 172 C117 184 98 189 80 190 C62 189 43 184 34 172 C27 162 38 152 48 135 C57 119 56 103 49 85 C42 67 29 50 22 27 Z"/>';
      shape = '<path d="M148 19 C139 47 126 65 119 84 C111 106 113 125 127 145 C141 165 137 176 121 186 C107 194 94 197 86 199 C83 201 82 204 82 207 C82 211 87 213 93 216 C101 220 101 226 94 229 C88 232 72 232 66 229 C59 226 59 220 67 216 C73 213 78 211 78 207 C78 204 77 201 74 199 C66 197 53 194 39 186 C23 176 19 165 33 145 C47 125 49 106 41 84 C34 65 21 47 12 19"/><path d="M12 19 H148"/><path d="M25 224 Q80 212 135 224 Q135 231 80 234 Q25 231 25 224 Z"/>';
      fillTop = 27;
      fillBottom = 183;
    } else if (String(glass) === '8') {
      clipShape = '<path d="M27 29 Q80 20 133 29 L119 174 Q117 187 108 192 Q80 199 52 192 Q43 187 41 174 Z"/>';
      shape = '<path d="M140 21 L125 178 Q123 195 111 202 Q80 211 49 202 Q37 195 35 178 L20 21"/><path d="M20 21 H140"/><path d="M38 176 Q80 190 122 176"/>';
      fillTop = 29;
      fillBottom = 193;
    } else if (String(glass) === '9' || String(glass) === '10') {
      clipShape = '<path d="M43 63 Q80 74 117 63 L117 171 Q117 186 107 195 Q80 204 53 195 Q43 186 43 171 Z"/>';
      shape = '<path d="M43 55 L43 171 Q43 186 53 195 Q80 204 107 195 Q117 186 117 171 L117 55"/><path d="M43 55 H117"/><path d="M117 83 C145 79 158 95 158 123 C158 151 145 167 117 163"/><path d="M117 98 C135 95 145 105 145 123 C145 141 135 151 117 148"/><path d="M43 171 Q80 183 117 171"/>';
      fillTop = 63;
      fillBottom = 204;
    } else if (String(glass) === '11') {
      clipShape = '<path d="M15 35 C10 63 13 107 27 134 C39 157 57 166 80 169 C103 166 121 157 133 134 C147 107 150 63 145 35 Z"/>';
      shape = '<path d="M10 27 C4 62 9 108 25 137 C39 162 59 169 76 172 C81 178 81 188 80 199 C79 210 70 214 55 217 C35 221 25 225 25 229 Q80 236 135 229 C135 225 125 221 105 217 C90 214 81 210 80 199 C79 188 79 178 84 172 C101 169 121 162 135 137 C151 108 156 62 150 27"/><path d="M10 27 H150"/>';
      fillTop = 35;
      fillBottom = 163;
    }

    const total = fillBottom - fillTop;
    const weights = layers.map((layer) => {
      const value = Number(layer.ratio ?? layer.amount);
      return Number.isFinite(value) && value > 0 ? value : 0;
    });
    const sum = weights.reduce((totalWeight, weight) => totalWeight + weight, 0);
    const effectiveWeights = sum ? weights : layers.map(() => 1);
    const denominator = sum || layers.length;
    let y = fillBottom;
    let rectangles = '';

    layers.forEach((layer, index) => {
      const height = index === layers.length - 1
        ? y - fillTop
        : total * effectiveWeights[index] / denominator;
      y -= height;
      rectangles += `<rect x="0" y="${y}" width="170" height="${height + 0.5}" fill="${esc(layer.color)}"/>`;
    });

    return `<svg viewBox="0 0 170 270" aria-label="Cocktailglas" role="img">
      <defs><clipPath id="glassClip">${clipShape}</clipPath></defs>
      <g clip-path="url(#glassClip)">${rectangles}</g>
      <g fill="none" stroke="#2a383c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${shape}</g>
    </svg>`;
  }

  function fillDetailContent(recipe) {
    const state = recipeState(recipe);
    const links = state.links
      .map((link) => ({ item: byId(db.ingredients, link.id_ingredient), link }))
      .filter((entry) => entry.item);
    const layers = links.map((entry) => ({ color: ingredientColor(entry.item), amount: Number(entry.link.amount) || 1 }));
    const sum = layers.reduce((total, layer) => total + layer.amount, 0) || 1;

    $('#detailTitle').textContent = recipe.title;
    // Immer Kategorie; Zutaten-Zaehler bei vollstaendig mit Haken und hellgruen.
    const meta = [`<span class="tag">${esc(categoryName(recipe.category))}</span>`];
    if (glassName(recipe.glass)) meta.push(`<span class="tag">${esc(glassName(recipe.glass))}</span>`);
    if (Number(recipe.rating || 0) > 0) meta.push(`<span class="rating">★ ${Number(recipe.rating).toFixed(1)}</span>`);
    if (state.total) {
      const countLabel = state.complete
        ? `✓ ${state.owned}/${state.total} Zutaten`
        : `${state.owned}/${state.total} Zutaten`;
      meta.push(`<span class="tag ${state.complete ? 'ready' : ''}">${countLabel}</span>`);
    }
    $('#detailMeta').innerHTML = meta.join('');

    $('#detailIngredients').innerHTML = links.length
      ? links.map((entry, index) => `
          <li>
            <span class="dot" style="background:${esc(layers[index].color)};--dot-color:${esc(layers[index].color)}"></span>
            <span class="amount">${entry.link.amount != null ? `${esc(entry.link.amount)} ${esc(unitName(entry.link.unit))}` : ''}</span>
            <span class="name">${esc(entry.item.title)}</span>
            <span class="${owned(entry.item._id) ? 'owned-mark' : 'missing-mark'}">${owned(entry.item._id) ? '✓' : 'fehlt'}</span>
          </li>
        `).join('')
      : '<li class="muted-small">Keine Zutaten erfasst</li>';

    const method = methodFor(recipe.description);
    const preparation = (recipe.description || '').trim();
    $('#detailMethod').innerHTML = method ? `<span class="detail-method">🍸 ${esc(method)}</span>` : '';
    $('#detailMethod').style.display = method ? '' : 'none';
    $('#detailPrep').textContent = preparation || 'Keine Zubereitungshinweise hinterlegt.';
    $('#detailPrepSection').style.display = preparation || method ? '' : 'none';
    $('#detailGlass').innerHTML = links.length
      ? glassSvg(recipe.glass || '1', layers.map((layer) => ({ ...layer, ratio: layer.amount / sum })))
      : '<div class="detail-empty-glass">Kein Rezeptinhalt</div>';
    $('#detailEditBtn').dataset.editId = String(recipe._id);
    updateDetailNav();
  }

  function updateDetailNav() {
    const index = visibleRecipes.findIndex((recipe) => String(recipe._id) === String(currentDetailId));
    const total = visibleRecipes.length;
    const counter = $('#detailNavCounter');
    if (counter) {
      counter.textContent = index >= 0 && total > 0 ? `${index + 1} / ${total}` : '';
    }
  }

  function openDetail(id, direction = null) {
    const recipe = byId(db.recipes, id);
    if (!recipe) return;

    currentDetailId = String(recipe._id);
    const modal = $('#detailModal');
    const panel = document.querySelector('.detail-modal');
    const alreadyOpen = modal.classList.contains('open');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (alreadyOpen && direction && panel && !reduceMotion) {
      detailAnimating = true;
      const exitX = direction === 'next' ? '-110%' : '110%';
      const enterX = direction === 'next' ? '110%' : '-110%';

      panel.style.transition = 'transform .28s ease, opacity .28s ease';
      panel.style.transform = `translateX(${exitX})`;
      panel.style.opacity = '0';

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        panel.removeEventListener('transitionend', onOutEnd);
        fillDetailContent(recipe);
        panel.style.transition = 'none';
        panel.style.transform = `translateX(${enterX})`;
        panel.style.opacity = '0';
        void panel.offsetWidth;
        requestAnimationFrame(() => {
          panel.style.transition = 'transform .28s ease, opacity .28s ease';
          panel.style.transform = 'translateX(0)';
          panel.style.opacity = '1';
          setTimeout(() => {
            panel.style.transition = '';
            panel.style.transform = '';
            panel.style.opacity = '';
            detailAnimating = false;
          }, 300);
        });
      };

      const onOutEnd = (event) => {
        if (event.target !== panel) return;
        if (event.propertyName && event.propertyName !== 'transform') return;
        finish();
      };
      panel.addEventListener('transitionend', onOutEnd);
      setTimeout(finish, 300);
    } else {
      fillDetailContent(recipe);
      modal.classList.add('open');
      detailAnimating = false;
    }
  }

  function navigateDetail(delta) {
    if (!currentDetailId || detailAnimating || !visibleRecipes.length) return;
    const index = visibleRecipes.findIndex((recipe) => String(recipe._id) === String(currentDetailId));
    if (index < 0) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= visibleRecipes.length) return;
    const direction = delta > 0 ? 'next' : 'prev';
    openDetail(visibleRecipes[nextIndex]._id, direction);
  }

  function closeDetail() {
    $('#detailModal').classList.remove('open');
    currentDetailId = null;
    detailAnimating = false;
    const panel = document.querySelector('.detail-modal');
    if (panel) {
      panel.style.transform = '';
      panel.style.opacity = '';
      panel.style.transition = '';
    }
    detailSwipe.active = false;
  }

  function onDetailPointerDown(event) {
    if (event.button != null && event.button !== 0) return;
    if (event.target.closest('button, a, input, select, textarea, label')) return;
    const panel = document.querySelector('.detail-modal');
    if (!panel || !panel.contains(event.target)) return;
    detailSwipe.active = true;
    detailSwipe.pointerId = event.pointerId;
    detailSwipe.startX = event.clientX;
    detailSwipe.startY = event.clientY;
    detailSwipe.dx = 0;
    detailSwipe.dy = 0;
    try { panel.setPointerCapture(event.pointerId); } catch (error) { /* optional */ }
  }

  function onDetailPointerMove(event) {
    if (!detailSwipe.active || detailSwipe.pointerId !== event.pointerId || detailAnimating) return;
    detailSwipe.dx = event.clientX - detailSwipe.startX;
    detailSwipe.dy = event.clientY - detailSwipe.startY;
    if (Math.abs(detailSwipe.dx) > Math.abs(detailSwipe.dy) && Math.abs(detailSwipe.dx) > 8) {
      const panel = document.querySelector('.detail-modal');
      if (panel) {
        const damp = Math.max(-140, Math.min(140, detailSwipe.dx * 0.4));
        panel.style.transition = 'none';
        panel.style.transform = `translateX(${damp}px)`;
        panel.style.opacity = String(1 - Math.min(0.2, Math.abs(damp) / 500));
      }
    }
  }

  function onDetailPointerUp(event) {
    if (!detailSwipe.active || detailSwipe.pointerId !== event.pointerId) return;
    detailSwipe.active = false;
    const panel = document.querySelector('.detail-modal');
    const dx = detailSwipe.dx;
    const dy = detailSwipe.dy;
    const threshold = Math.min(80, window.innerWidth * 0.18);
    try { if (panel) panel.releasePointerCapture(event.pointerId); } catch (error) { /* optional */ }
    if (Math.abs(dx) >= threshold && Math.abs(dx) >= Math.abs(dy) * 1.2) {
      if (dx < 0) navigateDetail(1);
      else navigateDetail(-1);
      return;
    }
    if (panel) {
      panel.style.transition = 'transform .22s ease, opacity .22s ease';
      panel.style.transform = 'translateX(0)';
      panel.style.opacity = '1';
      setTimeout(() => { panel.style.transition = ''; panel.style.transform = ''; panel.style.opacity = ''; }, 240);
    }
  }

  function onDetailPointerCancel(event) {
    if (!detailSwipe.active || detailSwipe.pointerId !== event.pointerId) return;
    detailSwipe.active = false;
    const panel = document.querySelector('.detail-modal');
    if (panel) {
      panel.style.transition = 'transform .22s ease, opacity .22s ease';
      panel.style.transform = 'translateX(0)';
      panel.style.opacity = '1';
      setTimeout(() => { panel.style.transition = ''; panel.style.transform = ''; panel.style.opacity = ''; }, 240);
    }
  }

  function openEditor(id = null) {
    const recipe = id ? byId(db.recipes, id) : null;
    $('#recipeId').value = recipe ? String(recipe._id) : '';
    $('#modalTitle').textContent = recipe ? 'Rezept bearbeiten' : 'Neues Rezept';
    $('#recipeTitle').value = recipe?.title || '';
    $('#recipeDescription').value = recipe?.description || '';
    $('#recipeCategory').innerHTML = db.category
      .map((category) => `<option value="${esc(category._id)}">${esc(category.title)}</option>`)
      .join('');
    $('#recipeGlass').innerHTML = '<option value="">Nicht angegeben</option>' + db.glasses
      .map((glass) => `<option value="${esc(glass._id)}">${esc(glass.title)}</option>`)
      .join('');

    if (recipe) {
      $('#recipeCategory').value = String(recipe.category || '');
      $('#recipeGlass').value = String(recipe.glass || '');
      $('#recipeRating').value = recipe.rating || 0;
      $('#recipeTaste').value = recipe.basic_taste || 0;
      $('#recipeAlcohol').value = recipe.alcohol_strength || 0;
      $('#recipeConsistency').value = recipe.consistency || 0;
    } else {
      if (db.category.length) $('#recipeCategory').value = String(db.category[0]._id);
      $('#recipeRating').value = 0;
      $('#recipeTaste').value = 0;
      $('#recipeAlcohol').value = 0;
      $('#recipeConsistency').value = 0;
    }

    $('#recipeIngredientRows').innerHTML = '';
    if (recipe) linksFor(recipe._id).forEach((link) => addIngredientRow(link.id_ingredient, link.amount, link.unit));
    if (!recipe || !linksFor(recipe._id).length) addIngredientRow();
    $('#deleteRecipeBtn').style.display = recipe ? 'inline-flex' : 'none';
    $('#recipeModal').classList.add('open');
    $('#recipeTitle').focus();
  }

  function closeEditor() {
    $('#recipeModal').classList.remove('open');
  }

  function openMenu() {
    if ($('#menuToggle').disabled) return;
    $('#appDrawer').classList.add('open');
    $('#appDrawer').setAttribute('aria-hidden', 'false');
    $('#drawerBackdrop').hidden = false;
    requestAnimationFrame(() => $('#drawerBackdrop').classList.add('open'));
    $('#menuToggle').setAttribute('aria-expanded', 'true');
    document.body.classList.add('drawer-open');
    $('#closeMenu').focus();
  }

  function closeMenu(returnFocus = true) {
    $('#appDrawer').classList.remove('open');
    $('#appDrawer').setAttribute('aria-hidden', 'true');
    $('#drawerBackdrop').classList.remove('open');
    $('#drawerBackdrop').hidden = true;
    $('#menuToggle').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('drawer-open');
    if (returnFocus) $('#menuToggle').focus();
  }

  function togglePanel(button, panel) {
    const open = panel.hidden;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  function deleteRecipe(id) {
    const recipe = byId(db.recipes, id);
    if (!recipe || !confirm(`„${recipe.title}“ wirklich löschen?`)) return;
    db.recipes = db.recipes.filter((item) => String(item._id) !== String(id));
    db.recipesToIngredients = db.recipesToIngredients.filter((link) => String(link.id_recipe) !== String(id));
    db.recipesToSets = db.recipesToSets.filter((link) => String(link.id_recipe) !== String(id));
    closeEditor();
    persist();
    render();
  }

  function setupNewIngredientControls() {
    const form = $('#addIngredientForm');
    const row = form?.querySelector('.add-ing-row');
    const name = $('#newIngredient');
    const add = row?.querySelector('button[type="submit"]');
    if (!form || !row || !name || !add || $('#newIngredientColor')) return;

    newIngredientAlcoholic = false;
    const color = document.createElement('input');
    color.type = 'color';
    color.id = 'newIngredientColor';
    color.className = 'ingredient-color-dot';
    color.value = '#E3FFFC';
    color.title = 'Farbe der neuen Zutat auswählen';
    color.setAttribute('aria-label', 'Farbe der neuen Zutat auswählen');

    const glass = document.createElement('button');
    glass.type = 'button';
    glass.id = 'newIngredientAlcoholToggle';
    glass.className = 'ingredient-alcohol-toggle new-ingredient-alcohol-toggle';
    glass.setAttribute('aria-label', 'Nicht alkoholisch – anklicken, um als alkoholisch zu markieren');
    glass.title = glass.getAttribute('aria-label');
    glass.innerHTML = cocktailGlassIcon(false);
    glass.addEventListener('click', () => {
      newIngredientAlcoholic = !newIngredientAlcoholic;
      const label = newIngredientAlcoholic
        ? 'Alkoholisch – anklicken, um als nicht alkoholisch zu markieren'
        : 'Nicht alkoholisch – anklicken, um als alkoholisch zu markieren';
      glass.innerHTML = cocktailGlassIcon(newIngredientAlcoholic);
      glass.setAttribute('aria-label', label);
      glass.title = label;
    });

    row.classList.add('ingredient-entry-row');
    row.replaceChildren(color, glass, name, add);
  }

  $('#menuToggle').addEventListener('click', openMenu);
  $('#closeMenu').addEventListener('click', () => closeMenu());
  $('#drawerBackdrop').addEventListener('click', () => closeMenu());
  $('#themeToggle').addEventListener('click', () => applyTheme(document.body.classList.contains('theme-dark') ? 'light' : 'dark'));
  $('#settingsToggle').addEventListener('click', () => togglePanel($('#settingsToggle'), $('#settingsContent')));
  $('#ingredientsToggle').addEventListener('click', () => togglePanel($('#ingredientsToggle'), $('#ingredientsContent')));
  $('#filtersToggle').addEventListener('click', () => togglePanel($('#filtersToggle'), $('#filtersContent')));

  $('#reloadBtn').addEventListener('click', async () => {
    if (!confirm('Möchten Sie die barmanager_db.json wirklich neu von der Synology einlesen? Alle lokalen Änderungen werden dabei zurückgesetzt.')) return;
    const button = $('#reloadBtn');
    button.disabled = true;
    $('#saveStatus').textContent = 'Lade Datenbank neu …';
    try {
      const response = await fetch(`./bm/barmanager_db.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
      });
      if (!response.ok) throw Error(`HTTP ${response.status} – Datei nicht gefunden oder nicht lesbar`);
      const freshDb = await response.json();
      try {
        localStorage.removeItem(STORE_KEY);
        sessionStorage.clear();
      } catch (error) {
        // Das erneute Laden soll auch ohne Speicherberechtigungen möglich sein.
      }
      setDatabase(freshDb);
      $('#saveStatus').textContent = 'barmanager_db.json neu eingelesen';
      closeMenu(false);
    } catch (error) {
      console.error('Fehler beim Neu-Einlesen der DB:', error);
      $('#saveStatus').textContent = 'Fehler beim Einlesen der DB';
      alert(`Die barmanager_db.json konnte nicht neu eingelesen werden: ${error.message}`);
    } finally {
      button.disabled = false;
    }
  });

  $('#importBtn').addEventListener('click', () => $('#fileInput').click());
  $('#welcomeImport').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      setDatabase(JSON.parse(await file.text()));
      $('#saveStatus').textContent = `Geladen: ${file.name}`;
      closeMenu(false);
    } catch (error) {
      alert(`Die Datei konnte nicht geladen werden: ${error.message}`);
    }
    event.target.value = '';
  });

  $('#exportBtn').addEventListener('click', () => {
    if (!db) return;
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'barmanager_db_bearbeitet.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('#saveStatus').textContent = 'JSON-Datei exportiert';
  });

  $('#ingredientSearch').addEventListener('input', renderIngredients);
  $('#recipeSearch').addEventListener('input', renderRecipes);
  ['availabilityFilter', 'ratingFilter', 'categoryFilter', 'tasteFilter', 'alcoholFilter', 'consistencyFilter']
    .forEach((id) => $('#' + id).addEventListener('change', renderRecipes));

  $('#resetFiltersBtn').addEventListener('click', () => {
    for (const id of ['availabilityFilter', 'ratingFilter', 'categoryFilter', 'tasteFilter', 'alcoholFilter', 'consistencyFilter']) {
      for (const input of $('#' + id).querySelectorAll('input[type="checkbox"]')) input.checked = false;
    }
    renderRecipes();
  });

  $('#ingredientList').addEventListener('input', (event) => {
    const element = event.target.closest('[data-color-input]');
    if (!element) return;
    const ingredient = byId(db.ingredients, element.dataset.colorInput);
    if (!ingredient || !/^#[0-9a-f]{6}$/i.test(element.value)) return;
    ingredient.color = element.value.toUpperCase();
    ingredient.modified = String(Date.now());
    persist();
  });

  $('#ingredientList').addEventListener('change', (event) => {
    const checkbox = event.target.closest('[data-own]');
    if (!checkbox) return;
    const ingredient = byId(db.ingredients, checkbox.dataset.own);
    if (ingredient) {
      ingredient.available = checkbox.checked ? '1' : '0';
      ingredient.modified = String(Date.now());
    }
    persist();
    renderRecipes();
    renderIngredients();
  });

  $('#ingredientList').addEventListener('click', (event) => {
    const alcoholToggle = event.target.closest('[data-alcohol-toggle]');
    if (alcoholToggle) {
      event.preventDefault();
      event.stopPropagation();
      const ingredient = byId(db.ingredients, alcoholToggle.dataset.alcoholToggle);
      if (!ingredient) return;
      ingredient.alcoholic = String(ingredient.alcoholic) === '1' ? '0' : '1';
      ingredient.modified = String(Date.now());
      persist();
      renderIngredients();
      return;
    }

    const deleteButton = event.target.closest('[data-delete-ingredient]');
    if (!deleteButton) return;
    const id = deleteButton.dataset.deleteIngredient;
    const ingredient = byId(db.ingredients, id);
    if (!ingredient) return;
    const uses = db.recipesToIngredients.filter((link) => String(link.id_ingredient) === String(id)).length;
    const warning = uses
      ? `\n\nDiese Zutat wird in ${uses} Rezept-Zeile(n) verwendet. Die Verknüpfungen werden ebenfalls entfernt.`
      : '';
    if (!confirm(`Zutat „${ingredient.title}“ löschen?${warning}`)) return;
    db.ingredients = db.ingredients.filter((item) => String(item._id) !== String(id));
    db.recipesToIngredients = db.recipesToIngredients.filter((link) => String(link.id_ingredient) !== String(id));
    persist();
    render();
  });

  setupNewIngredientControls();
  $('#addIngredientForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const title = $('#newIngredient').value.trim();
    const alcoholic = newIngredientAlcoholic ? '1' : '0';
    const color = $('#newIngredientColor')?.value || '#E3FFFC';
    if (!title) return;

    if (db.ingredients.some((ingredient) => ingredient.title.toLocaleLowerCase('de') === title.toLocaleLowerCase('de') && String(ingredient.deleted || '0') !== '1')) {
      alert('Diese Zutat ist bereits vorhanden.');
      return;
    }

    db.ingredients.push({
      _id: nextId(db.ingredients),
      title,
      alcoholic,
      available: '0',
      color: ingredientColor({ color }),
      modified: '0',
      creator: 'bmUser',
      created: String(Date.now()),
      deleted: '0'
    });
    $('#newIngredient').value = '';
    newIngredientAlcoholic = false;
    $('#newIngredientAlcoholToggle').innerHTML = cocktailGlassIcon(false);
    $('#newIngredientAlcoholToggle').setAttribute('aria-label', 'Nicht alkoholisch – anklicken, um als alkoholisch zu markieren');
    $('#newIngredientAlcoholToggle').title = $('#newIngredientAlcoholToggle').getAttribute('aria-label');
    if ($('#newIngredientColor')) $('#newIngredientColor').value = '#E3FFFC';
    persist();
    render();
  });

  $('#newRecipeBtn').addEventListener('click', () => {
    closeMenu(false);
    openEditor();
  });

  $('#recipeGrid').addEventListener('click', (event) => {
    const editButton = event.target.closest('[data-edit-recipe]');
    if (editButton) {
      event.stopPropagation();
      openEditor(editButton.dataset.editRecipe);
      return;
    }
    const card = event.target.closest('[data-open-detail]');
    if (card) openDetail(card.dataset.openDetail);
  });

  $('#recipeGrid').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('[data-open-detail]');
    if (card) {
      event.preventDefault();
      openDetail(card.dataset.openDetail);
    }
  });

  $('#closeDetail').addEventListener('click', closeDetail);
  $('#detailCloseBtn').addEventListener('click', closeDetail);
  $('#detailModal').addEventListener('click', (event) => {
    if (event.target === $('#detailModal')) closeDetail();
  });
  $('#detailEditBtn').addEventListener('click', () => {
    const id = $('#detailEditBtn').dataset.editId;
    closeDetail();
    if (id) openEditor(id);
  });

  const detailPanel = document.querySelector('.detail-modal');
  if (detailPanel) {
    detailPanel.addEventListener('pointerdown', onDetailPointerDown);
    detailPanel.addEventListener('pointermove', onDetailPointerMove);
    detailPanel.addEventListener('pointerup', onDetailPointerUp);
    detailPanel.addEventListener('pointercancel', onDetailPointerCancel);
    detailPanel.addEventListener('lostpointercapture', onDetailPointerCancel);
  }

  document.addEventListener('keydown', (event) => {
    if ($('#detailModal').classList.contains('open')) {
      if (event.key === 'Escape') {
        closeDetail();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigateDetail(-1);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigateDetail(1);
        return;
      }
    }
    if (event.key !== 'Escape') return;
    if ($('#recipeModal').classList.contains('open')) closeEditor();
    else if ($('#appDrawer').classList.contains('open')) closeMenu();
  });

  $('#closeModal').addEventListener('click', closeEditor);
  $('#cancelModal').addEventListener('click', closeEditor);
  $('#recipeModal').addEventListener('click', (event) => {
    if (event.target === $('#recipeModal')) closeEditor();
  });
  $('#addRecipeIngredient').addEventListener('click', () => addIngredientRow());
  $('#recipeIngredientRows').addEventListener('click', (event) => {
    const button = event.target.closest('.remove-row');
    if (!button) return;
    const rows = $('#recipeIngredientRows');
    if (rows.children.length > 1) {
      button.closest('.ing-row').remove();
    } else {
      button.closest('.ing-row').querySelector('.row-ingredient').value = '';
      button.closest('.ing-row').querySelector('.row-amount').value = '';
    }
  });

  $('#recipeForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = $('#recipeId').value;
    const title = $('#recipeTitle').value.trim();
    const parts = [...$('#recipeIngredientRows').querySelectorAll('.ing-row')]
      .map((row) => ({
        ingredient: row.querySelector('.row-ingredient').value,
        amount: row.querySelector('.row-amount').value,
        unit: row.querySelector('.row-unit').value
      }))
      .filter((part) => part.ingredient);

    if (!title) {
      alert('Bitte gib dem Rezept einen Namen.');
      return;
    }
    if (new Set(parts.map((part) => part.ingredient)).size !== parts.length) {
      alert('Eine Zutat ist mehrfach eingetragen. Bitte fasse sie zu einer Zeile zusammen.');
      return;
    }

    const stamp = String(Date.now());
    const rating = parseFloat($('#recipeRating').value || 0);
    const taste = $('#recipeTaste').value;
    const alcohol = $('#recipeAlcohol').value;
    const consistency = $('#recipeConsistency').value;
    let recipe;

    if (id) {
      recipe = byId(db.recipes, id);
      Object.assign(recipe, {
        title,
        description: $('#recipeDescription').value.trim(),
        category: $('#recipeCategory').value,
        glass: $('#recipeGlass').value || '',
        rating,
        basic_taste: taste,
        alcohol_strength: alcohol,
        consistency,
        modified: stamp
      });
    } else {
      recipe = {
        _id: nextId(db.recipes),
        title,
        description: $('#recipeDescription').value.trim(),
        category: $('#recipeCategory').value,
        glass: $('#recipeGlass').value || '',
        rating,
        basic_taste: taste,
        alcohol_strength: alcohol,
        consistency,
        views: '0',
        last_view: '0',
        creator: 'bmUser',
        created: stamp,
        modified: stamp
      };
      db.recipes.push(recipe);
    }

    db.recipesToIngredients = db.recipesToIngredients.filter((link) => String(link.id_recipe) !== String(recipe._id));
    parts.forEach((part) => db.recipesToIngredients.push({
      _id: nextId(db.recipesToIngredients),
      id_recipe: String(recipe._id),
      id_ingredient: String(part.ingredient),
      amount: Number(part.amount || 0),
      unit: String(part.unit || '1')
    }));

    persist();
    closeEditor();
    render();
  });

  $('#deleteRecipeBtn').addEventListener('click', () => deleteRecipe($('#recipeId').value));

  async function initDatabase() {
    try {
      const cached = localStorage.getItem(STORE_KEY);
      if (cached) {
        setDatabase(JSON.parse(cached));
        $('#saveStatus').textContent = 'Lokaler Arbeitsstand geladen';
        return;
      }
    } catch (error) {
      console.warn('Lokaler Zwischenspeicher konnte nicht geladen werden.', error);
    }

    try {
      $('#saveStatus').textContent = 'Lade barmanager_db.json …';
      const response = await fetch(`./bm/barmanager_db.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw Error(`HTTP ${response.status} – Datei nicht gefunden oder nicht lesbar`);
      setDatabase(await response.json());
      $('#saveStatus').textContent = 'barmanager_db.json geladen';
    } catch (error) {
      console.error('Fehler beim Laden der JSON-Datei:', error);
      $('#saveStatus').textContent = 'Datenbank nicht geladen – bitte JSON-Datei importieren';
    }
  }

  let initialTheme = 'dark';
  try {
    initialTheme = localStorage.getItem(THEME_KEY) || 'dark';
  } catch (error) {
    // Standardmäßig dunkles Theme verwenden.
  }
  applyTheme(initialTheme);
  initDatabase();
})();