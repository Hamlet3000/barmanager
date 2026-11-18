(() => {
'use strict';
const STORE_KEY='barbuch-db-v1';
let db=null;
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId=(arr,id)=>arr.find(x=>String(x._id)===String(id));
const activeIngredients=()=>db.ingredients.filter(i=>String(i.deleted||'0')!=='1');
const linksFor=rid=>db.recipesToIngredients.filter(x=>String(x.id_recipe)===String(rid));
const categoryName=id=>byId(db.category,id)?.title||'Ohne Kategorie';
const glassName=id=>byId(db.glasses,id)?.title||'';
const unitName=id=>byId(db.units,id)?.title||'';

function nextId(arr){return String(Math.max(0,...arr.map(x=>Number(x._id)||0))+1)}

function persist(){if(!db)return;try{localStorage.setItem(STORE_KEY,JSON.stringify(db));$('#saveStatus').textContent='Lokal gespeichert';}catch(e){$('#saveStatus').textContent='Nicht lokal speicherbar – bitte exportieren';}}

function setDatabase(data){if(!data||!Array.isArray(data.recipes)||!Array.isArray(data.ingredients)||!Array.isArray(data.recipesToIngredients))throw new Error('Die Datei enthält keine erwarteten Rezept- und Zutatenlisten.');
  db=data; db.category=Array.isArray(db.category)?db.category:[];db.glasses=Array.isArray(db.glasses)?db.glasses:[];db.units=Array.isArray(db.units)?db.units:[];db.recipesToSets=Array.isArray(db.recipesToSets)?db.recipesToSets:[];
  $('#welcome').style.display='none';$('#recipeArea').style.display='block';$('#inventoryPanel').style.display='block';$('#exportBtn').disabled=false;populateFilters();render();persist();}

function populateFilters(){const old=$('#categoryFilter').value;$('#categoryFilter').innerHTML='<option value="">Alle Kategorien</option>'+db.category.map(c=>`<option value="${esc(c._id)}">${esc(c.title)}</option>`).join('');$('#categoryFilter').value=old;}

function owned(id){return String(byId(db.ingredients,id)?.available||'0')==='1';}

function recipeState(recipe){const links=linksFor(recipe._id);if(!links.length)return {complete:false,total:0,owned:0,links};const existing=links.filter(l=>byId(db.ingredients,l.id_ingredient));const have=existing.filter(l=>owned(l.id_ingredient)).length;return {complete:existing.length>0&&have===existing.length,total:existing.length,owned:have,links};}

function renderIngredients(){if(!db)return;const q=$('#ingredientSearch').value.trim().toLocaleLowerCase('de');const list=activeIngredients().filter(i=>i.title.toLocaleLowerCase('de').includes(q)).sort((a,b)=>a.title.localeCompare(b.title,'de'));
  $('#ownedCount').textContent=`${activeIngredients().filter(i=>owned(i._id)).length} / ${activeIngredients().length}`;
  $('#ingredientList').innerHTML=list.length?list.map(i=>`<label class="ingredient"><input type="checkbox" data-own="${esc(i._id)}" ${owned(i._id)?'checked':''}><span class="ingredient-name"><span>${esc(i.title)}</span><small>${i.alcoholic==='1'?'alkoholisch':''}</small></span><button class="icon-btn" type="button" data-delete-ingredient="${esc(i._id)}" title="Zutat löschen" aria-label="${esc(i.title)} löschen">×</button></label>`).join(''):'<p class="muted-small">Keine passenden Zutaten.</p>';
}

function renderRecipes(){if(!db)return;const q=$('#recipeSearch').value.trim().toLocaleLowerCase('de');
  const cat=$('#categoryFilter').value;
  const taste=$('#tasteFilter').value;
  const alcohol=$('#alcoholFilter').value;
  const consistency=$('#consistencyFilter').value;
  const avail=$('#availabilityFilter').value;
  const minRating=Number($('#ratingFilter').value||0);

  let recipes=db.recipes.filter(r=>{const state=recipeState(r);
    if(cat&&String(r.category)!==cat)return false;
    if(taste&&String(r.basic_taste||0)!==taste)return false;
    if(alcohol&&String(r.alcohol_strength||0)!==alcohol)return false;
    if(consistency&&String(r.consistency||0)!==consistency)return false;
    if(avail==='complete'&&!state.complete)return false;
    if(avail==='missing'&&state.complete)return false;
    if(minRating&&Number(r.rating||0)<minRating)return false;

    if(q){
      const catTitle=categoryName(r.category).toLocaleLowerCase('de');
      const glassTitle=glassName(r.glass).toLocaleLowerCase('de');
      const ingredientText=state.links.map(l=>byId(db.ingredients,l.id_ingredient)?.title||'').join(' ').toLocaleLowerCase('de');
      const textToSearch=(r.title+' '+(r.description||'')+' '+catTitle+' '+glassTitle+' '+ingredientText).toLocaleLowerCase('de');
      if(!textToSearch.includes(q))return false;
    }
    return true;
  });

  recipes.sort((a,b)=>a.title.localeCompare(b.title,'de'));
  $('#resultLine').textContent=`${recipes.length} ${recipes.length===1?'Rezept':'Rezepte'}${avail==='complete'?' · alle Zutaten vorhanden':''}`;
  
  $('#recipeGrid').innerHTML=recipes.length?recipes.map(r=>{const s=recipeState(r);const ing=s.links.map(l=>({item:byId(db.ingredients,l.id_ingredient),link:l})).filter(x=>x.item);
   const ingredientsHtml=ing.length?ing.slice(0,5).map(({item,link})=>`<span class="${owned(item._id)?'owned':'missing'}">${esc(item.title)}</span>${link.amount!=null?` <small>${esc(link.amount)} ${esc(unitName(link.unit))}</small>`:''}`).join(' · ')+(ing.length>5?` <span>+${ing.length-5}</span>`:''):'<span class="missing">Noch keine Zutaten erfasst</span>';
   const ratingVal=Number(r.rating||0);
   const ratingHtml=ratingVal>0?`<span class="recipe-rating">★ ${ratingVal.toFixed(1)}</span>`:'<span></span>';
   return `<article class="panel recipe ${s.complete?'complete':''}" data-open-detail="${esc(r._id)}" tabindex="0" role="button" aria-label="${esc(r.title)} anzeigen"><div class="recipe-top"><h3>${esc(r.title)}</h3><span class="tag ${s.complete?'ready':''}">${s.complete?'✓ Mixbar':esc(categoryName(r.category))}</span></div><div class="recipe-meta"><span>${esc(categoryName(r.category))}${glassName(r.glass)?' · '+esc(glassName(r.glass)):''}</span>${ratingHtml}</div><div class="recipe-ings">${ingredientsHtml}</div><div class="recipe-foot"><span class="availability">${s.total?`${s.owned} von ${s.total} Zutaten da`:'Keine Zutaten'}</span><button class="edit-link" type="button" data-edit-recipe="${esc(r._id)}">Bearbeiten →</button></div></article>`;
  }).join(''):'<div class="panel empty"><strong>Nichts gefunden</strong>Ändere die Suche oder den Filter – oder lege ein neues Rezept an.</div>';
}

function render(){renderIngredients();renderRecipes();}

function makeUnitOptions(selected){return db.units.map(u=>`<option value="${esc(u._id)}" ${String(u._id)===String(selected)?'selected':''}>${esc(u.title)}</option>`).join('');}

function makeIngredientOptions(selected){return '<option value="">Zutat auswählen</option>'+activeIngredients().slice().sort((a,b)=>a.title.localeCompare(b.title,'de')).map(i=>`<option value="${esc(i._id)}" ${String(i._id)===String(selected)?'selected':''}>${esc(i.title)}</option>`).join('');}

function addIngredientRow(ingredientId='',amount='',unitId='1'){
 const row=document.createElement('div');row.className='ing-row';row.innerHTML=`<select class="row-ingredient" aria-label="Zutat">${makeIngredientOptions(ingredientId)}</select><input class="row-amount" type="number" min="0" step="any" value="${esc(amount)}" placeholder="Menge" aria-label="Menge"><select class="row-unit" aria-label="Einheit">${makeUnitOptions(unitId)}</select><button class="icon-btn remove-row" type="button" aria-label="Zutatenzeile entfernen">×</button>`;$('#recipeIngredientRows').append(row);
}

/* ===== Ingredient colors & glass illustration ===== */
const COLOR_PALETTE = ['#e85d4c','#f0a202','#4caf50','#2196f3','#9c27b0','#ff7043','#26a69a','#ef5350','#ab47bc','#42a5f5','#66bb6a','#ffa726','#ec407a','#5c6bc0','#26c6da','#8d6e63'];
const KEYWORD_COLORS = [
  [/rum|cachaca|pisco/i, '#c47a3a'],
  [/tequila|mezcal/i, '#d4c46a'],
  [/gin|genever/i, '#a8d5c4'],
  [/wodka|vodka/i, '#d0e4f0'],
  [/whiskey|whisky|bourbon|scotch/i, '#b5651d'],
  [/cognac|brandy|armagnac/i, '#c47a3a'],
  [/sekt|champagn|prosecco|crémant|sparkling/i, '#f5e6a3'],
  [/wein|wine|port|sherry/i, '#8b2252'],
  [/likör|liqueur|amaretto|cointreau|curacao|triple|grand marnier|kahlua|baileys|irish cream|maraschino|galliano|frangelico|southern|drambuie|benedictine|chartreuse|campari|aperol|vermouth|pastis|pernod|absinth/i, '#e070a0'],
  [/limette|lime|zitron|lemon|citrus/i, '#c5e063'],
  [/orange|blutorange|mandarine/i, '#ff9f1c'],
  [/ananas|pineapple/i, '#f4d35e'],
  [/erdbeer|strawberry|himbeer|raspberry|kirsch|cherry|cranberr|granatapfel|pomegranate|brombeer|johannis/i, '#e63946'],
  [/maracuja|passion|mango|pfirsich|peach|aprikose|apricot|banane|banana|melone|guave/i, '#f4a261'],
  [/minze|mint|basilikum|kraut/i, '#2a9d8f'],
  [/cola|kaffee|coffee|schokolad|chocolate|kakao/i, '#5c4033'],
  [/milch|sahne|cream|eis|kokos|coconut/i, '#f5f0e6'],
  [/sirup|syrup|zucker|sugar|honig|honey|agave|grenadine/i, '#e9c46a'],
  [/soda|tonic|ginger|bitter lemon|wasser|water/i, '#90e0ef'],
  [/saft|juice/i, '#f4a261'],
];

function getIngredientColor(title, index) {
  const t = String(title || '');
  for (const [re, col] of KEYWORD_COLORS) {
    if (re.test(t)) return col;
  }
  return COLOR_PALETTE[index % COLOR_PALETTE.length];
}

function detectMethod(desc) {
  const d = (desc || '').toLowerCase();
  if (/muddl|zerreib|zerstoß|zerdrücken/.test(d)) return 'Muddle';
  if (/shaken|schütteln|shake/.test(d)) return 'Shake';
  if (/rühren|stir|gerührt/.test(d)) return 'Stir';
  if (/build|aufbauen|direkt im glas|ins glas/.test(d)) return 'Build';
  if (/blend|mixen|pürier/.test(d)) return 'Blend';
  return null;
}

function buildGlassSVG(glassId, layers) {
  // layers: [{color, ratio}] bottom → top
  const g = String(glassId || '1');
  let shapes = '';
  // 2 Cocktailschale, 1 Longdrink, 3 Tumbler, 7 Hurricane, 8 Shot, 4 Sekt, 5 Tulpe, 6 Cognac, 10 Tasse
  if (g === '2') shapes = buildCoupeSVG(layers);
  else if (g === '4' || g === '5') shapes = buildFluteSVG(layers);
  else if (g === '8') shapes = buildShotSVG(layers);
  else if (g === '7') shapes = buildHurricaneSVG(layers);
  else if (g === '6') shapes = buildSnifterSVG(layers);
  else if (g === '3') shapes = buildTumblerSVG(layers);
  else if (g === '10') shapes = buildMugSVG(layers);
  else shapes = buildHighballSVG(layers);
  return `<svg viewBox="0 0 160 240" width="160" height="240" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${shapes}</svg>`;
}

function stackLiquids(layers, x, width, topY, bottomY) {
  const totalH = bottomY - topY;
  if (!layers.length) return `<rect x="${x}" y="${topY}" width="${width}" height="${totalH}" fill="#dfe6e3" opacity="0.4"/>`;
  let y = bottomY;
  let parts = '';
  layers.forEach(L => {
    const h = Math.max(3, L.ratio * totalH);
    y -= h;
    parts += `<rect x="${x}" y="${y.toFixed(1)}" width="${width}" height="${h.toFixed(1)}" fill="${L.color}"/>`;
  });
  return parts;
}

function buildHighballSVG(layers) {
  const x=48, w=64, top=40, bot=190;
  return `
    <defs><clipPath id="cHB"><rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="4"/></clipPath></defs>
    <g clip-path="url(#cHB)">${stackLiquids(layers, x, w, top+8, bot-4)}</g>
    <rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="4" fill="none" stroke="#2a383c" stroke-width="2.4"/>
    <ellipse cx="${x+w/2}" cy="${bot+6}" rx="18" ry="4" fill="#2a383c" opacity="0.15"/>
    <path d="M${x+4},${top+2} Q${x+w/2},${top-6} ${x+w-4},${top+2}" fill="none" stroke="#2a383c" stroke-width="1.5" opacity="0.35"/>
  `;
}

function buildCoupeSVG(layers) {
  // Bowl on stem – liquid sits in the wide bowl only
  const path = 'M28,68 C28,68 36,118 58,132 L58,178 L82,178 L82,132 C104,118 112,68 112,68 Z';
  return `
    <defs><clipPath id="cCoupe"><path d="${path}"/></clipPath></defs>
    <g clip-path="url(#cCoupe)">${stackLiquids(layers, 28, 84, 70, 132)}</g>
    <path d="${path}" fill="none" stroke="#2a383c" stroke-width="2.3"/>
    <line x1="58" y1="178" x2="58" y2="200" stroke="#2a383c" stroke-width="2.3"/>
    <line x1="82" y1="178" x2="82" y2="200" stroke="#2a383c" stroke-width="2.3"/>
    <ellipse cx="70" cy="208" rx="26" ry="5" fill="none" stroke="#2a383c" stroke-width="2.2"/>
    <path d="M30,68 Q70,58 110,68" fill="none" stroke="#2a383c" stroke-width="2"/>
  `;
}

function buildFluteSVG(layers) {
  const path = 'M58,35 L52,150 L52,185 L88,185 L88,150 L82,35 Z';
  return `
    <defs><clipPath id="cFlute"><path d="${path}"/></clipPath></defs>
    <g clip-path="url(#cFlute)">${stackLiquids(layers, 52, 36, 40, 150)}</g>
    <path d="${path}" fill="none" stroke="#2a383c" stroke-width="2.2"/>
    <ellipse cx="70" cy="192" rx="20" ry="4.5" fill="none" stroke="#2a383c" stroke-width="2"/>
    <path d="M58,35 Q70,28 82,35" fill="none" stroke="#2a383c" stroke-width="1.8"/>
  `;
}

function buildShotSVG(layers) {
  const x=55, w=50, top=80, bot=175;
  return `
    <defs><clipPath id="cShot"><rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="3"/></clipPath></defs>
    <g clip-path="url(#cShot)">${stackLiquids(layers, x, w, top+4, bot-3)}</g>
    <rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="3" fill="none" stroke="#2a383c" stroke-width="2.3"/>
    <ellipse cx="${x+w/2}" cy="${bot+5}" rx="14" ry="3.5" fill="#2a383c" opacity="0.12"/>
  `;
}

function buildHurricaneSVG(layers) {
  const path = 'M55,30 C40,55 38,90 48,120 C38,150 42,175 55,190 L85,190 C98,175 102,150 92,120 C102,90 100,55 85,30 Z';
  return `
    <defs><clipPath id="cHur"><path d="${path}"/></clipPath></defs>
    <g clip-path="url(#cHur)">${stackLiquids(layers, 40, 60, 35, 185)}</g>
    <path d="${path}" fill="none" stroke="#2a383c" stroke-width="2.3"/>
    <ellipse cx="70" cy="198" rx="18" ry="4" fill="#2a383c" opacity="0.12"/>
  `;
}

function buildSnifterSVG(layers) {
  const path = 'M45,70 C35,95 38,140 55,155 L55,180 L85,180 L85,155 C102,140 105,95 95,70 Z';
  return `
    <defs><clipPath id="cSnif"><path d="${path}"/></clipPath></defs>
    <g clip-path="url(#cSnif)">${stackLiquids(layers, 38, 64, 75, 155)}</g>
    <path d="${path}" fill="none" stroke="#2a383c" stroke-width="2.3"/>
    <line x1="55" y1="180" x2="55" y2="195" stroke="#2a383c" stroke-width="2.2"/>
    <line x1="85" y1="180" x2="85" y2="195" stroke="#2a383c" stroke-width="2.2"/>
    <ellipse cx="70" cy="202" rx="22" ry="4.5" fill="none" stroke="#2a383c" stroke-width="2"/>
    <path d="M47,70 Q70,58 93,70" fill="none" stroke="#2a383c" stroke-width="2"/>
  `;
}

function buildTumblerSVG(layers) {
  const x=42, w=76, top=70, bot=190;
  return `
    <defs><clipPath id="cTum"><rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="5"/></clipPath></defs>
    <g clip-path="url(#cTum)">${stackLiquids(layers, x, w, top+6, bot-4)}</g>
    <rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="5" fill="none" stroke="#2a383c" stroke-width="2.4"/>
    <ellipse cx="${x+w/2}" cy="${bot+6}" rx="20" ry="4" fill="#2a383c" opacity="0.12"/>
  `;
}

function buildMugSVG(layers) {
  const x=40, w=70, top=55, bot=185;
  return `
    <defs><clipPath id="cMug"><rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="6"/></clipPath></defs>
    <g clip-path="url(#cMug)">${stackLiquids(layers, x, w, top+6, bot-4)}</g>
    <rect x="${x}" y="${top}" width="${w}" height="${bot-top}" rx="6" fill="none" stroke="#2a383c" stroke-width="2.4"/>
    <path d="M${x+w},${top+25} Q${x+w+28},${top+50} ${x+w},${top+95}" fill="none" stroke="#2a383c" stroke-width="2.4"/>
    <ellipse cx="${x+w/2}" cy="${bot+6}" rx="18" ry="4" fill="#2a383c" opacity="0.12"/>
  `;
}

function openDetail(id) {
  const r = byId(db.recipes, id);
  if (!r) return;
  const state = recipeState(r);
  const links = state.links
    .map(l => ({ item: byId(db.ingredients, l.id_ingredient), link: l }))
    .filter(x => x.item);

  // Build color layers (bottom = first / larger amounts preferred)
  const measurable = links.filter(x => {
    const u = String(x.link.unit);
    return u === '1' || u === '9' || u === '14'; // cl, fl.oz, oz
  });
  let layers = [];
  if (measurable.length) {
    const total = measurable.reduce((s, x) => s + (Number(x.link.amount) || 0), 0) || 1;
    const ordered = measurable.slice().reverse();
    layers = ordered.map((x, i) => ({
      color: getIngredientColor(x.item.title, i),
      ratio: Math.max(0.05, (Number(x.link.amount) || 0) / total),
      title: x.item.title
    }));
    const sum = layers.reduce((s, L) => s + L.ratio, 0) || 1;
    layers.forEach(L => { L.ratio = L.ratio / sum; });
  } else if (links.length) {
    const n = links.length;
    layers = links.slice().reverse().map((x, i) => ({
      color: getIngredientColor(x.item.title, i),
      ratio: 1 / n,
      title: x.item.title
    }));
  }

  $('#detailTitle').textContent = r.title;
  const ratingVal = Number(r.rating || 0);
  const metaParts = [];
  metaParts.push(`<span class="tag ${state.complete ? 'ready' : ''}">${state.complete ? '✓ Mixbar' : esc(categoryName(r.category))}</span>`);
  if (glassName(r.glass)) metaParts.push(`<span class="tag">${esc(glassName(r.glass))}</span>`);
  if (ratingVal > 0) metaParts.push(`<span class="rating">★ ${ratingVal.toFixed(1)}</span>`);
  if (state.total) metaParts.push(`<span class="tag">${state.owned}/${state.total} Zutaten</span>`);
  $('#detailMeta').innerHTML = metaParts.join('');

  // Ingredients list with matching colors
  const colorById = {};
  links.forEach((x, i) => {
    // find color from layers or assign
    const fromLayer = layers.find(L => L.title === x.item.title);
    colorById[x.item._id] = fromLayer ? fromLayer.color : getIngredientColor(x.item.title, i);
  });
  $('#detailIngredients').innerHTML = links.length
    ? links.map((x, i) => {
        const col = colorById[x.item._id] || getIngredientColor(x.item.title, i);
        const amt = x.link.amount != null ? `${esc(x.link.amount)} ${esc(unitName(x.link.unit))}` : '';
        const have = owned(x.item._id);
        return `<li><span class="dot" style="background:${col}"></span><span class="amount">${amt}</span><span class="name">${esc(x.item.title)}</span><span class="${have ? 'owned-mark' : 'missing-mark'}">${have ? '✓' : 'fehlt'}</span></li>`;
      }).join('')
    : '<li class="muted-small">Keine Zutaten erfasst</li>';

  // Preparation
  const method = detectMethod(r.description);
  const methodEl = $('#detailMethod');
  if (method) {
    methodEl.innerHTML = `<span class="detail-method">🍸 ${esc(method)}</span>`;
    methodEl.style.display = '';
  } else {
    methodEl.innerHTML = '';
    methodEl.style.display = 'none';
  }
  const prep = (r.description || '').trim();
  $('#detailPrep').textContent = prep || 'Keine Zubereitungshinweise hinterlegt.';
  $('#detailPrepSection').style.display = prep || method ? '' : 'none';

  // Glass graphic
  $('#detailGlass').innerHTML = links.length
    ? buildGlassSVG(r.glass, layers)
    : '<div class="detail-empty-glass">Kein Rezeptinhalt</div>';

  $('#detailEditBtn').dataset.editId = String(r._id);
  $('#detailModal').classList.add('open');
}

function closeDetail() {
  $('#detailModal').classList.remove('open');
}

function openEditor(id=null){
const r=id?byId(db.recipes,id):null;$('#recipeId').value=r?String(r._id):'';$('#modalTitle').textContent=r?'Rezept bearbeiten':'Neues Rezept';$('#recipeTitle').value=r?.title||'';$('#recipeDescription').value=r?.description||'';
 $('#recipeCategory').innerHTML=db.category.map(c=>`<option value="${esc(c._id)}">${esc(c.title)}</option>`).join('');$('#recipeGlass').innerHTML='<option value="">Nicht angegeben</option>'+db.glasses.map(g=>`<option value="${esc(g._id)}">${esc(g.title)}</option>`).join('');
 if(r){
   $('#recipeCategory').value=String(r.category||'');
   $('#recipeGlass').value=String(r.glass||'');
   $('#recipeRating').value=r.rating||0;
   $('#recipeTaste').value=r.basic_taste||0;
   $('#recipeAlcohol').value=r.alcohol_strength||0;
   $('#recipeConsistency').value=r.consistency||0;
 }else{
   if(db.category.length)$('#recipeCategory').value=String(db.category[0]._id);
   $('#recipeRating').value=0;
   $('#recipeTaste').value=0;
   $('#recipeAlcohol').value=0;
   $('#recipeConsistency').value=0;
 }
 $('#recipeIngredientRows').innerHTML='';if(r){linksFor(r._id).forEach(l=>addIngredientRow(l.id_ingredient,l.amount,l.unit));}if(!r||!linksFor(r._id).length)addIngredientRow();$('#deleteRecipeBtn').style.display=r?'inline-flex':'none';$('#recipeModal').classList.add('open');$('#recipeTitle').focus();}

function closeEditor(){$('#recipeModal').classList.remove('open');}

function deleteRecipe(id){const r=byId(db.recipes,id);if(!r)return;if(!confirm(`„${r.title}“ wirklich löschen?`))return;db.recipes=db.recipes.filter(x=>String(x._id)!==String(id));db.recipesToIngredients=db.recipesToIngredients.filter(x=>String(x.id_recipe)!==String(id));db.recipesToSets=db.recipesToSets.filter(x=>String(x.id_recipe)!==String(id));closeEditor();persist();render();}
$('#importBtn').addEventListener('click',()=>$('#fileInput').click());$('#welcomeImport').addEventListener('click',()=>$('#fileInput').click());
$('#fileInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());setDatabase(data);$('#saveStatus').textContent=`Geladen: ${file.name}`;}catch(err){alert('Die Datei konnte nicht geladen werden: '+err.message);}e.target.value='';});
$('#exportBtn').addEventListener('click',()=>{if(!db)return;const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='barmanager_db_bearbeitet.json';a.click();URL.revokeObjectURL(a.href);$('#saveStatus').textContent='JSON-Datei exportiert';});
$('#ingredientSearch').addEventListener('input',renderIngredients);
$('#recipeSearch').addEventListener('input',renderRecipes);
$('#categoryFilter').addEventListener('change',renderRecipes);
$('#tasteFilter').addEventListener('change',renderRecipes);
$('#alcoholFilter').addEventListener('change',renderRecipes);
$('#consistencyFilter').addEventListener('change',renderRecipes);
$('#availabilityFilter').addEventListener('change',renderRecipes);
$('#ratingFilter').addEventListener('change',renderRecipes);

$('#resetFiltersBtn').addEventListener('click',()=>{
  $('#recipeSearch').value='';
  $('#categoryFilter').value='';
  $('#tasteFilter').value='';
  $('#alcoholFilter').value='';
  $('#consistencyFilter').value='';
  $('#availabilityFilter').value='';
  $('#ratingFilter').value='';
  renderRecipes();
});

$('#ingredientList').addEventListener('change',e=>{const cb=e.target.closest('[data-own]');if(!cb)return;const i=byId(db.ingredients,cb.dataset.own);if(i){i.available=cb.checked?'1':'0';i.modified=String(Date.now());}persist();renderRecipes();renderIngredients();});
$('#ingredientList').addEventListener('click',e=>{const b=e.target.closest('[data-delete-ingredient]');if(!b)return;const id=b.dataset.deleteIngredient;const ing=byId(db.ingredients,id);const uses=db.recipesToIngredients.filter(x=>String(x.id_ingredient)===String(id)).length;const warning=uses?`\n\nDiese Zutat wird in ${uses} Rezept-Zeile(n) verwendet. Die Verknüpfungen werden ebenfalls entfernt.`:'';if(!confirm(`Zutat „${ing.title}“ löschen?${warning}`))return;db.ingredients=db.ingredients.filter(x=>String(x._id)!==String(id));db.recipesToIngredients=db.recipesToIngredients.filter(x=>String(x.id_ingredient)!==String(id));persist();render();});
$('#addIngredientForm').addEventListener('submit',e=>{e.preventDefault();const title=$('#newIngredient').value.trim();const isAlcoholic=$('#newIngredientAlcoholic').checked?'1':'0';if(!title)return;if(db.ingredients.some(i=>i.title.toLocaleLowerCase('de')===title.toLocaleLowerCase('de')&&String(i.deleted||'0')!=='1')){alert('Diese Zutat ist bereits vorhanden.');return;}db.ingredients.push({_id:nextId(db.ingredients),title,alcoholic:isAlcoholic,available:'0',modified:'0',creator:'bmUser',created:String(Date.now()),deleted:'0'});$('#newIngredient').value='';$('#newIngredientAlcoholic').checked=false;persist();render();});
$('#newRecipeBtn').addEventListener('click',()=>openEditor());
$('#recipeGrid').addEventListener('click',e=>{
  const editBtn=e.target.closest('[data-edit-recipe]');
  if(editBtn){e.stopPropagation();openEditor(editBtn.dataset.editRecipe);return;}
  const card=e.target.closest('[data-open-detail]');
  if(card)openDetail(card.dataset.openDetail);
});
$('#recipeGrid').addEventListener('keydown',e=>{
  if(e.key!=='Enter'&&e.key!==' ')return;
  const card=e.target.closest('[data-open-detail]');
  if(card){e.preventDefault();openDetail(card.dataset.openDetail);}
});
$('#closeDetail').addEventListener('click',closeDetail);
$('#detailCloseBtn').addEventListener('click',closeDetail);
$('#detailModal').addEventListener('click',e=>{if(e.target===$('#detailModal'))closeDetail();});
$('#detailEditBtn').addEventListener('click',()=>{
  const id=$('#detailEditBtn').dataset.editId;
  closeDetail();
  if(id)openEditor(id);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if($('#detailModal').classList.contains('open'))closeDetail();
  else if($('#recipeModal').classList.contains('open'))closeEditor();
});
$('#closeModal').addEventListener('click',closeEditor);
$('#cancelModal').addEventListener('click',closeEditor);$('#recipeModal').addEventListener('click',e=>{if(e.target===$('#recipeModal'))closeEditor();});
$('#addRecipeIngredient').addEventListener('click',()=>addIngredientRow());$('#recipeIngredientRows').addEventListener('click',e=>{const b=e.target.closest('.remove-row');if(b){const rows=$('#recipeIngredientRows');if(rows.children.length>1)b.closest('.ing-row').remove();else{b.closest('.ing-row').querySelector('.row-ingredient').value='';b.closest('.ing-row').querySelector('.row-amount').value='';}}});
$('#recipeForm').addEventListener('submit',e=>{e.preventDefault();const id=$('#recipeId').value;const title=$('#recipeTitle').value.trim();const ingredientLinks=[...$('#recipeIngredientRows').querySelectorAll('.ing-row')].map(row=>({ingredient:row.querySelector('.row-ingredient').value,amount:row.querySelector('.row-amount').value,unit:row.querySelector('.row-unit').value})).filter(x=>x.ingredient);
 if(!title){alert('Bitte gib dem Rezept einen Namen.');return;}if(new Set(ingredientLinks.map(x=>x.ingredient)).size!==ingredientLinks.length){alert('Eine Zutat ist mehrfach eingetragen. Bitte fasse sie zu einer Zeile zusammen.');return;}
 const stamp=String(Date.now());let recipe;
 const ratingVal=parseFloat($('#recipeRating').value||0);
 const tasteVal=$('#recipeTaste').value;
 const alcoholVal=$('#recipeAlcohol').value;
 const consistencyVal=$('#recipeConsistency').value;

 if(id){
   recipe=byId(db.recipes,id);
   Object.assign(recipe,{title,description:$('#recipeDescription').value.trim(),category:$('#recipeCategory').value,glass:$('#recipeGlass').value||'',rating:ratingVal,basic_taste:tasteVal,alcohol_strength:alcoholVal,consistency:consistencyVal,modified:stamp});
 }else{
   recipe={_id:nextId(db.recipes),title,description:$('#recipeDescription').value.trim(),category:$('#recipeCategory').value,glass:$('#recipeGlass').value||'',rating:ratingVal,basic_taste:tasteVal,alcohol_strength:alcoholVal,consistency:consistencyVal,views:'0',last_view:'0',creator:'bmUser',created:stamp,modified:stamp};
   db.recipes.push(recipe);
 }
 db.recipesToIngredients=db.recipesToIngredients.filter(x=>String(x.id_recipe)!==String(recipe._id));ingredientLinks.forEach(x=>db.recipesToIngredients.push({_id:nextId(db.recipesToIngredients),id_recipe:String(recipe._id),id_ingredient:String(x.ingredient),amount:Number(x.amount||0),unit:String(x.unit||'1')}));persist();closeEditor();render();});
$('#deleteRecipeBtn').addEventListener('click',()=>deleteRecipe($('#recipeId').value));

  // Collapsible toggles for mobile
  function setupCollapsible(headerEl, contentEl, storageKey, defaultCollapsedOnMobile=true){
    if(!headerEl||!contentEl)return;
    const isMobile=()=>window.matchMedia('(max-width:900px)').matches;
    const apply=(collapsed)=>{
      contentEl.classList.toggle('collapsed',collapsed);
      headerEl.setAttribute('aria-expanded',collapsed?'false':'true');
      if(storageKey)try{localStorage.setItem(storageKey,collapsed?'1':'0')}catch(e){}
    };
    // Initial state
    let collapsed=false;
    try{
      const stored=localStorage.getItem(storageKey);
      if(stored!==null)collapsed=stored==='1';
      else if(defaultCollapsedOnMobile&&isMobile())collapsed=true;
    }catch(e){}
    apply(collapsed);

    const toggle=()=>{
      apply(contentEl.classList.contains('collapsed')===false);
    };
    headerEl.addEventListener('click',toggle);
    headerEl.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});
  }

  setupCollapsible($('#inventoryToggle'),$('#inventoryContent'),'barbuch-inv-collapsed',true);
  setupCollapsible($('#filtersToggle'),$('#filtersContent'),'barbuch-filters-collapsed',true);

  // Automatisches Laden: zuerst lokaler Arbeitsstand, sonst barmanager_db.json aus demselben Verzeichnis
  async function initDatabase() {
    try {
      const cached = localStorage.getItem(STORE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        setDatabase(parsed);
        $('#saveStatus').textContent = 'Lokaler Arbeitsstand geladen';
        return;
      }
    } catch (e) {
      console.warn('Lokaler Zwischenspeicher konnte nicht geladen werden.', e);
    }

    // Keine lokalen Daten → JSON aus demselben Ordner laden (funktioniert auf Synology NAS / Webserver)
    try {
      $('#saveStatus').textContent = 'Lade barmanager_db.json …';
      const response = await fetch('barmanager_db.json');
      if (!response.ok) {
        throw new Error('HTTP ' + response.status + ' – Datei nicht gefunden oder nicht lesbar');
      }
      const data = await response.json();
      setDatabase(data);
      $('#saveStatus').textContent = 'barmanager_db.json geladen';
    } catch (err) {
      console.error('Fehler beim Laden der JSON-Datei:', err);
      $('#saveStatus').textContent = 'Fehler: barmanager_db.json konnte nicht geladen werden';
      // Welcome-Screen bleibt sichtbar; manueller Import über Button ist weiterhin möglich
    }
  }

  initDatabase();
})();