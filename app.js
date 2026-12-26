"use strict";
/* AUTO VIDEO AI — logique de l'application (aucune dépendance externe).
   Flux : 1 Radar → 2-3 Créer → 4-6 Studio → 7 Chaînes (validation humaine) → publication manuelle.
   Données : football-trends.json (lu) ; packs dans localStorage ("avai.projects"). */
const $ = id => document.getElementById(id);
let availableVoices = [];
let recorder = null;
let recordedChunks = [];
let importedVideoURL = null;
let importedVideoFile = null;
let subtitleCues = [];
let activeUtterance = null;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}


// ══════════ 1. RADAR · onglet Radar (lit football-trends.json) ══════════
let radarItems = [];
function radarMessage(code) {
  const m = {
    offline: "Tu es hors ligne. Reconnecte-toi puis appuie sur « Actualiser ».",
    network: "Connexion impossible au fichier des tendances. Vérifie ta connexion.",
    notfound: "Le fichier football-trends.json est introuvable. Lance le workflow AUTO TREND RADAR dans l’onglet Actions de GitHub.",
    json: "Le fichier football-trends.json est illisible. Relance le workflow AUTO TREND RADAR.",
    empty: "Le fichier est valide mais ne contient aucune actualité. Les flux BBC/Guardian étaient peut-être indisponibles : relance le workflow."
  };
  return m[code] || ("Erreur inattendue : " + code);
}
function mixSources(items) {
  const groups = new Map();
  items.forEach(item => {
    const key = item.source || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  const queues = Array.from(groups.values()), mixed = [];
  while (mixed.length < items.length) queues.forEach(q => { if (q.length) mixed.push(q.shift()); });
  return mixed;
}
function formatDate(value) {
  const time = Date.parse(value);
  return isNaN(time) ? String(value) : new Date(time).toLocaleDateString("fr-FR");
}
async function loadRadar() {
  const status = $("radar-status"), list = $("trend-list");
  status.className = "status"; status.textContent = "Récupération des tendances…";
  try {
    if (navigator.onLine === false) throw new Error("offline");
    let response;
    try { response = await fetch("./football-trends.json?t=" + Date.now(), {cache:"no-store"}); }
    catch (e) { throw new Error("network"); }
    if (response.status === 404) throw new Error("notfound");
    if (!response.ok) throw new Error("Serveur : code " + response.status);
    let data;
    try { data = await response.json(); } catch (e) { throw new Error("json"); }
    const items = Array.isArray(data) ? data : (data.stories || data.articles || data.trends || data.items || []);
    if (!items.length) throw new Error("empty");
    radarItems = mixSources(items).slice(0, 20);
    list.innerHTML = radarItems.map((item, index) => {
      const title = item.title || item.name || item.headline || "Actualité sans titre";
      const source = item.source || item.publisher || item.site || "Source";
      const date = item.date || item.published || item.pubDate || "";
      const url = item.url || item.link || "";
      return '<div class="item"><strong>' + (index + 1) + '. ' + escapeHTML(title) + '</strong><small>' + escapeHTML(source) + (date ? " · " + escapeHTML(formatDate(date)) : "") + (item.rumour ? " · Rumeur possible" : "") + '</small><div class="row" style="margin-top:6px">' + (url ? '<a style="color:#8fc2ff" href="' + escapeHTML(url) + '" target="_blank" rel="noopener">Lire la source</a>' : '') + '<button class="secondary mini" onclick="useTrend(' + index + ')">Utiliser comme sujet</button></div></div>';
    }).join("");
    let msg = radarItems.length + " tendance(s) chargée(s).";
    let cls = "status good";
    const when = data && data.updated_at ? Date.parse(data.updated_at) : NaN;
    if (!isNaN(when)) {
      const hours = Math.round((Date.now() - when) / 3600000);
      msg += " Mise à jour il y a " + hours + " h.";
      if (hours > 6) { msg += " Données anciennes : vérifie que le workflow GitHub Actions tourne."; cls = "status bad"; }
    }
    status.textContent = msg; status.className = cls;
  } catch (error) {
    status.textContent = radarMessage(error.message); status.className = "status bad";
    list.innerHTML = '<p class="note">Aucune tendance à afficher.</p>';
  }
}
function useTrend(i) {
  showTab("create");
  const it = radarItems[i]; if (!it) return;
  $("topic").value = it.title || "";
  $("topic").scrollIntoView({behavior:"smooth", block:"center"});
  $("score-result").textContent = "Sujet repris depuis le radar. Clique sur « Analyser le sujet » ou « Générer le script ».";
}


// ══════════ 2. CRÉER · score du sujet ══════════
function hasWord(text, word) {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^\\p{L}])" + esc + "([^\\p{L}]|$)", "u").test(text);
}

function scoreTopic() {
  const topic = $("topic").value.trim();
  if (!topic) { $("score-result").textContent = "Saisis d'abord un sujet."; return; }
  const lower = topic.toLowerCase();
  const terms = {
    star: ["mbappé","messi","ronaldo","haaland","vinicius","salah","benzema","neymar"],
    club: ["real madrid","barcelone","barcelona","manchester","psg","liverpool","arsenal","maroc","algérie"],
    emotion: ["choc","incroyable","scandale","officiel","urgent","surprise","historique","explose"],
    action: ["transfert","blessure","finale","but","victoire","défaite","limogé","signe","départ","record"]
  };
  let score = 35;
  Object.values(terms).forEach((words, i) => { if (words.some(word => hasWord(lower, word))) score += [18,14,13,12][i]; });
  if (topic.length > 35) score += 5;
  if (topic.includes("?") || topic.includes("!")) score += 3;
  score = Math.min(95, score);
  const level = score >= 80 ? "Très fort potentiel" : score >= 65 ? "Bon potentiel" : score >= 50 ? "Potentiel moyen" : "À retravailler";
  $("score-result").innerHTML = '<span class="score">' + score + '/100 · ' + level + '</span><br><span class="note">Score heuristique indicatif : vérifie l’actualité, l’intérêt du public et l’originalité avant publication.</span>';
}


// ══════════ 3. CRÉER · script (modèles FR/EN/AR/DZ) ══════════
let lastGenerated = "";
function regenerateIfUntouched() {
  const current = $("script-output").value;
  if (!current.trim() || current === lastGenerated) generateScript();
  else $("script-status").textContent = "Script modifié à la main conservé. Clique sur « Générer le script » pour le remplacer.";
}

function generateScript() {
  const topic = $("topic").value.trim() || "l'actualité du football";
  const lang = $("script-lang").value;
  const length = $("script-length").value;
  const duration = length === "short" ? 30 : length === "long" ? 90 : 60;
  const scripts = {
    fr: `Voici ce qu'il faut retenir sur ${topic}.\n\nLe sujet fait parler les supporters et pourrait avoir des conséquences importantes pour la suite. Mais attention : il faut distinguer les informations confirmées des rumeurs.\n\nPour bien comprendre, suivons les faits, le contexte et les prochaines étapes. Une annonce officielle ou une nouvelle déclaration pourrait encore changer la situation.\n\nEt toi, qu'en penses-tu ? Donne ton avis en commentaire et abonne-toi pour suivre toute l'actualité du football.`,
    en: `Here is what you need to know about ${topic}.\n\nFans are talking about this story, and it could have important consequences. But remember to separate confirmed information from rumours.\n\nLet's look at the facts, the context and what could happen next. An official statement or a new development may still change the situation.\n\nWhat do you think? Share your opinion in the comments and follow us for more football updates.`,
    ar: `إليكم أهم ما يجب معرفته حول ${topic}.\n\nهذا الموضوع يثير اهتمام جماهير كرة القدم وقد تكون له انعكاسات مهمة. لكن يجب دائماً التمييز بين المعلومات المؤكدة والشائعات.\n\nدعونا نتابع الحقائق والسياق وما يمكن أن يحدث لاحقاً. وقد يغيّر أي إعلان رسمي جديد مجرى الأحداث.\n\nما رأيكم؟ شاركونا آراءكم في التعليقات وتابعونا لمعرفة آخر أخبار كرة القدم.`,
    dz: `هادي أهم التفاصيل حول ${topic}.\n\nالموضوع راهو داير النقاش بين جماهير الكرة، وممكن تكون عندو تأثيرات مهمة. بصح لازم نفرقو بين الخبر المؤكد والإشاعة.\n\nنتبعو الحقائق والسياق وواش ممكن يصرا من بعد. أي تصريح رسمي جديد يقدر يبدل الأمور.\n\nواش رايكم؟ خليولنا رأيكم في التعليقات وتابعونا باش توصلكم آخر أخبار الكرة.`
  };
  let text = scripts[lang] || scripts.fr;
  if (duration === 30) text = text.split("\n\n").slice(0,3).join("\n\n");
  if (duration === 90) text += lang === "en" ? "\n\nWe will keep following this story and bring you verified updates as they become available." : lang === "ar" ? "\n\nسنواصل متابعة هذا الملف ونوافيكم بكل جديد مؤكد." : lang === "dz" ? "\n\nنبقاو نتابعو هاد القضية ونجيبو لكم كل جديد مؤكد." : "\n\nNous continuerons à suivre ce dossier et à vous apporter les informations vérifiées.";
  $("script-output").value = text;
  lastGenerated = text;
  $("script-status").textContent = "Script généré · durée cible approximative : " + duration + " secondes. Relis et vérifie les faits avant publication.";
}

async function copyScript() {
  const text = $("script-output").value;
  if (!text.trim()) { $("script-status").textContent = "Aucun script à copier."; return; }
  try {
    await navigator.clipboard.writeText(text);
    $("script-status").textContent = "Script copié.";
  } catch {
    $("script-output").select();
    $("script-status").textContent = "Sélectionne le texte puis utilise Copier.";
  }
}


function buildPrompt() {
  const topic = $("topic").value.trim();
  const facts = $("facts").value.trim();
  const lang = {fr: "en français", en: "in English", ar: "بالعربية الفصحى", dz: "en darija algérienne (jamais marocaine), écrite en lettres arabes"}[$("script-lang").value];
  const seconds = {short: 30, medium: 60, long: 90}[$("script-length").value];
  return "Écris un script de vidéo football " + lang + ", d'environ " + seconds + " secondes.\n" +
    "Sujet : " + topic + "\n" +
    "Faits fournis :\n" + (facts || "(aucun)") + "\n\n" +
    "Règles : utilise uniquement les faits fournis, n'invente ni citation, ni chiffre, ni transfert. " +
    "Présente une rumeur comme une rumeur. Propose 3 accroches, choisis la meilleure, puis donne : accroche, développement, révélation, conclusion, appel à l'action.";
}
async function copyPrompt() {
  if (!$("topic").value.trim()) { $("script-status").textContent = "Saisis d'abord un sujet."; return; }
  const text = buildPrompt();
  if (await copyText(text)) { $("script-status").textContent = "Demande copiée. Colle-la dans ton IA."; return; }
  $("script-output").value = text;
  $("script-output").select();
  $("script-status").textContent = "Copie automatique impossible : copie le texte sélectionné.";
}


// ══════════ 4. STUDIO · voix, sous-titres SRT ══════════
function refreshVoices() {
  if (!("speechSynthesis" in window)) {
    $("voice-status").textContent = "La synthèse vocale n'est pas prise en charge par ce navigateur.";
    return;
  }
  availableVoices = speechSynthesis.getVoices();
  const select = $("voice-select");
  const previous = select.value;
  select.innerHTML = '<option value="">Voix par défaut</option>';
  const allowed = ["fr", "en", "ar"]; // français, anglais, arabe (la darija utilise une voix arabe)
  availableVoices.forEach((voice, index) => {
    const base = voice.lang.replace(/_/g, "-").toLowerCase().split("-")[0];
    if (!allowed.includes(base)) return;
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = voice.name + " (" + voice.lang + ")";
    select.appendChild(option);
  });
  if (previous && availableVoices[Number(previous)]) select.value = previous;
}
function showRate() { $("rate-value").textContent = Number($("voice-rate").value).toFixed(1); }
function stopVoice() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  activeUtterance = null;
  $("subtitle-display").textContent = "Lecture arrêtée.";
}
function speakScript() {
  const text = $("script-output").value.trim();
  if (!text) { $("voice-status").textContent = "Génère ou écris d'abord un script."; return; }
  if (!("speechSynthesis" in window)) { $("voice-status").textContent = "Synthèse vocale indisponible sur cet appareil."; return; }
  speechSynthesis.cancel();
  const chunks = text.match(/[^.!?؟。]+[.!?؟。]?/g) || [text];
  subtitleCues = [];
  let cursor = 0;
  chunks.forEach(part => {
    const clean = part.trim();
    if (clean) {
      const words = clean.split(/\s+/).length;
      const duration = Math.max(1.2, words / 2.5);
      subtitleCues.push({start:cursor,end:cursor+duration,text:clean});
      cursor += duration;
    }
  });
  const selected = $("voice-select").value;
  const voice = selected !== "" ? availableVoices[Number(selected)] : pickVoice();
  chunks.filter(part => part.trim()).forEach((part, index, arr) => {
    const utterance = new SpeechSynthesisUtterance(part.trim());
    if (voice) utterance.voice = voice;
    utterance.rate = Number($("voice-rate").value);
    utterance.pitch = Number($("voice-pitch").value);
    utterance.onstart = () => { $("subtitle-display").textContent = part.trim(); };
    utterance.onend = () => {
      if (index === arr.length - 1) $("subtitle-display").textContent = "Narration terminée.";
    };
    utterance.onerror = event => { $("voice-status").textContent = "Erreur vocale : " + event.error; };
    activeUtterance = utterance;
    speechSynthesis.speak(utterance);
  });
  $("voice-status").textContent = "Lecture en cours. La disponibilité des voix dépend de ton téléphone et de ton navigateur.";
  if (!voice) $("voice-status").textContent += "\nAucune voix adaptée trouvée sur cet appareil : installe une voix dans les réglages de synthèse vocale d’Android.";
  if ($("script-lang").value === "dz") $("voice-status").textContent += "\nLa darija n’a pas de voix dédiée : une voix arabe est utilisée, l’accent sera approximatif.";
}

function exportSRT() {
  const text = $("script-output").value.trim();
  if (!text) { $("voice-status").textContent = "Aucun script à exporter."; return; }
  const parts = text.match(/[^.!?؟。]+[.!?؟。]?/g) || [text];
  let seconds = 0;
  const lines = [];
  const stamp = value => {
    const ms = Math.floor((value % 1) * 1000);
    const total = Math.floor(value);
    const h = String(Math.floor(total/3600)).padStart(2,"0");
    const m = String(Math.floor((total%3600)/60)).padStart(2,"0");
    const s = String(total%60).padStart(2,"0");
    return h + ":" + m + ":" + s + "," + String(ms).padStart(3,"0");
  };
  parts.forEach((part, i) => {
    const clean = part.trim();
    if (!clean) return;
    const duration = Math.max(1.5, clean.split(/\s+/).length / 2.5);
    lines.push((i+1) + "\n" + stamp(seconds) + " --> " + stamp(seconds+duration) + "\n" + clean);
    seconds += duration;
  });
  downloadBlob(new Blob([lines.join("\n\n")], {type:"text/plain;charset=utf-8"}), "sous-titres.srt");
  $("voice-status").textContent = "Fichier SRT téléchargé. Synchronisation estimée, à ajuster au montage.";
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}


// ══════════ 5. STUDIO · enregistrement micro ══════════
async function startRecording() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    $("rec-status").textContent = "Enregistrement non disponible dans ce navigateur.";
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    recordedChunks = [];
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
    recorder = new MediaRecorder(stream, mime ? {mimeType:mime} : undefined);
    recorder.ondataavailable = event => { if (event.data && event.data.size) recordedChunks.push(event.data); };
    recorder.onstop = () => {
      const blob = new Blob(recordedChunks, {type:recorder.mimeType || "audio/webm"});
      downloadBlob(blob, "enregistrement.webm");
      stream.getTracks().forEach(track => track.stop());
      $("rec-status").textContent = "Enregistrement terminé et téléchargé.";
      $("rec-start").disabled = false;
      $("rec-stop").disabled = true;
    };
    recorder.start();
    $("rec-start").disabled = true;
    $("rec-stop").disabled = false;
    $("rec-status").textContent = "Enregistrement en cours…";
  } catch (error) {
    $("rec-status").textContent = "Impossible d'accéder au microphone : " + error.message;
  }
}

function stopRecording() {
  if (recorder && recorder.state !== "inactive") {
    recorder.stop();
  }
}


// ══════════ 6. STUDIO · import / lecture / téléchargement vidéo ══════════
function importVideo(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("video/") &&
      !/\.(mp4|webm|mov)$/i.test(file.name)) {
    $("video-status").textContent = "Format vidéo non reconnu.";
    return;
  }

  if (importedVideoURL) {
    URL.revokeObjectURL(importedVideoURL);
  }

  importedVideoFile = file;
  importedVideoURL = URL.createObjectURL(file);

  const video = $("video-preview");
  video.pause();
  video.src = importedVideoURL;
  video.classList.remove("hidden");
  video.load();

  $("video-download").disabled = false;
  $("video-status").textContent = "Vidéo sélectionnée : " + file.name + " — chargement de l'aperçu…";
  $("video-status").className = "status good";

  video.onloadedmetadata = () => {
    $("video-status").textContent =
      "Vidéo importée avec succès : " + file.name +
      " · Durée : " + Math.round(video.duration) + " secondes.";
  };

  video.onerror = () => {
    $("video-status").textContent =
      "Le fichier est sélectionné, mais son format ne peut pas être lu par ce navigateur.";
    $("video-status").className = "status bad";
  };

  refreshVideoAssociation();
}

function refreshVideoAssociation() {
  const topic = $("topic").value.trim() || "Aucun sujet renseigné";
  const script = $("script-output").value.trim();

  $("video-association").textContent =
    "Sujet associé : " + topic +
    "\nScript : " + (script ? "Disponible" : "Aucun script généré") +
    "\nVidéo : " + (importedVideoFile ? importedVideoFile.name : "Aucune vidéo");
}

function downloadImportedVideo() {
  if (!importedVideoFile || !importedVideoURL) {
    $("video-status").textContent = "Aucune vidéo importée.";
    return;
  }

  const a = document.createElement("a");
  a.href = importedVideoURL;
  a.download = importedVideoFile.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function clearVideo() {
  const video = $("video-preview");
  video.pause();
  video.removeAttribute("src");
  video.load();
  video.classList.add("hidden");

  if (importedVideoURL) URL.revokeObjectURL(importedVideoURL);

  importedVideoURL = null;
  importedVideoFile = null;
  $("video-file").value = "";
  $("video-download").disabled = true;
  $("video-status").textContent = "Aucune vidéo importée.";
  $("video-association").textContent = "";
}

// ══════════ 7. CHAÎNES · packs, validation humaine, publication assistée ══════════
const CHANNELS = ["FOOTBALL ZONE","FUTURIA AI","MYSTÈRES DU MONDE","DÉCLIC","AMAZIGH WORLD","MONEY MIND","LOL FACTORY","PLANÈTE WOW","SAVOIR PLUS","IA SANS LIMITES"];
const STORE_KEY = "avai.projects";
let projects = [];
let deferredInstall = null;

function pickVoice() {
  const l = $("script-lang").value;
  const code = l === "fr" ? "fr" : l === "en" ? "en" : "ar";
  const m = availableVoices.filter(v => v.lang.toLowerCase().startsWith(code));
  return m.find(v => /natural|neural|online|google/i.test(v.name)) || m[0] || null;
}
function loadProjects() {
  try { projects = JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); } catch (e) { projects = []; }
  if (!Array.isArray(projects)) projects = [];
}
function saveProjects() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(projects)); return true; }
  catch (e) { $("proj-status").textContent = "Stockage du navigateur indisponible : exporte tes projets en JSON."; return false; }
}
function tag(s) { return "#" + String(s).replace(/[^\p{L}\p{N}]/gu, ""); }
function buildPack(topic, lang, channel, script) {
  const titles = {
    fr: topic + " : ce qu’il faut savoir",
    en: topic + ": what you need to know",
    ar: topic + ": كل ما يجب معرفته",
    dz: topic + ": واش صرا بالضبط؟"
  };
  const cta = {
    fr: "Abonne-toi et donne ton avis en commentaire.",
    en: "Subscribe and share your opinion in the comments.",
    ar: "اشتركوا وشاركونا رأيكم في التعليقات.",
    dz: "اشتركو وخليولنا رايكم في التعليقات."
  };
  const first = script.split("\n\n")[0] || topic;
  const words = topic.split(/\s+/).filter(w => w.length > 3).slice(0, 2).map(tag);
  const tags = [tag(channel), "#Shorts"].concat(words).concat([lang === "fr" ? "#Actu" : lang === "en" ? "#News" : "#أخبار"]);
  return {
    title: titles[lang].slice(0, 100),
    description: first + "\n\n" + cta[lang] + "\n\n" + tags.join(" "),
    hashtags: Array.from(new Set(tags)).slice(0, 6)
  };
}
function createPack() {
  const topic = $("topic").value.trim();
  if (!topic) { $("proj-status").textContent = "Saisis d’abord un sujet (ou utilise une tendance du radar)."; return; }
  if (!$("script-output").value.trim()) generateScript();
  const lang = $("script-lang").value, channel = $("channel-select").value, script = $("script-output").value;
  const pack = buildPack(topic, lang, channel, script);
  projects.unshift({id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), channel, lang, topic, script,
    title: pack.title, description: pack.description, hashtags: pack.hashtags, status: "brouillon", created: new Date().toISOString()});
  if (saveProjects()) $("proj-status").textContent = "Pack créé pour " + channel + " (statut : brouillon).";
  renderProjects();
}
function stClass(st) { return st === "validé" || st.startsWith("publié") ? "ok" : st === "rejeté" ? "no" : st === "à valider" ? "wait" : ""; }
function renderProjects() {
  const f = $("channel-filter").value;
  const list = projects.filter(p => !f || p.channel === f);
  $("proj-list").innerHTML = list.length ? list.map(p => {
    const b = (act, label, cls) => '<button class="' + (cls || "secondary") + ' mini" onclick="projAction(\'' + p.id + '\',\'' + act + '\')">' + label + '</button>';
    let acts = b("load", "Rouvrir") + b("copy", "Copier");
    if (p.status === "brouillon" || p.status === "rejeté") acts += b("submit", "Envoyer en validation");
    if (p.status === "à valider") acts += b("approve", "Valider", "green") + b("reject", "Rejeter", "red");
    if (p.status === "validé") acts += b("yt", "YouTube", "green") + b("tt", "TikTok", "green") + b("published", "Marquer publié");
    acts += b("delete", "Supprimer", "red");
    return '<div class="item"><strong>' + escapeHTML(p.title) + '</strong><small>' + escapeHTML(p.channel) + ' · ' + escapeHTML(p.lang.toUpperCase()) + '</small> <span class="st ' + stClass(p.status) + '">' + escapeHTML(p.status) + '</span><div class="note">' + escapeHTML(p.hashtags.join(" ")) + '</div><div class="row" style="margin-top:7px">' + acts + '</div></div>';
  }).join("") : '<p class="note">Aucun pack pour le moment.</p>';
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; }
}
async function projAction(id, act) {
  const p = projects.find(x => x.id === id); if (!p) return;
  const st = $("proj-status"), pack = p.title + "\n\n" + p.description;
  if (act === "submit") p.status = "à valider";
  else if (act === "reject") p.status = "rejeté";
  else if (act === "approve") {
    if (p.status !== "à valider") return;
    if (!confirm("Tu as relu le script, le titre et la description ? Valider pour publication manuelle ?")) return;
    p.status = "validé";
  } else if (act === "yt" || act === "tt") {
    if (p.status !== "validé") { st.textContent = "Validation humaine requise avant toute publication."; return; }
    const copied = await copyText(pack);
    window.open(act === "yt" ? "https://www.youtube.com/upload" : "https://www.tiktok.com/upload", "_blank", "noopener");
    st.textContent = (copied ? "Pack copié. " : "Copie impossible : utilise « Copier ». ") + "Envoie ta vidéo sur la page ouverte, puis appuie sur « Marquer publié ».";
    return;
  } else if (act === "published") { if (p.status !== "validé") return; p.status = "publié (manuel)"; }
  else if (act === "copy") { st.textContent = (await copyText(pack + "\n\n" + p.script)) ? "Pack copié." : "Copie impossible sur ce navigateur."; return; }
  else if (act === "load") {
    $("topic").value = p.topic; $("script-lang").value = p.lang; $("script-output").value = p.script; lastGenerated = p.script; $("channel-select").value = p.channel;
    showTab("create"); st.textContent = "Pack rouvert dans l’éditeur."; $("topic").scrollIntoView({behavior:"smooth", block:"center"}); return;
  } else if (act === "delete") {
    if (!confirm("Supprimer ce pack ?")) return;
    projects = projects.filter(x => x.id !== id);
  }
  saveProjects(); renderProjects();
}
function exportProjects() {
  if (!projects.length) { $("proj-status").textContent = "Aucun pack à exporter."; return; }
  downloadBlob(new Blob([JSON.stringify(projects, null, 2)], {type:"application/json"}), "auto-video-ai-packs.json");
}
function installApp() {
  if (!deferredInstall) return;
  deferredInstall.prompt(); deferredInstall = null; $("install-btn").classList.add("hidden");
}
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; $("install-btn").classList.remove("hidden"); });
function initChannels() {
  $("channel-select").innerHTML = CHANNELS.map(c => '<option>' + escapeHTML(c) + '</option>').join("");
  $("channel-filter").innerHTML = '<option value="">Toutes les chaînes</option>' + CHANNELS.map(c => '<option>' + escapeHTML(c) + '</option>').join("");
  loadProjects(); renderProjects();
}


// ══════════ 8. NAVIGATION · onglets ══════════
const TABS = ["home", "radar", "create", "studio", "channels", "settings"];
function showTab(name) {
  if (!TABS.includes(name)) name = "home";
  TABS.forEach(t => {
    $("tab-" + t).classList.toggle("active", t === name);
    const nav = $("nav-" + t);
    if (nav) nav.classList.toggle("on", t === name);
  });
  try { history.replaceState(null, "", "#" + name); } catch (e) {}
  window.scrollTo(0, 0);
}

// ══════════ DÉMARRAGE ══════════
window.addEventListener("DOMContentLoaded", () => {
  showTab(location.hash.slice(1));
  initChannels();
  loadRadar();
  refreshVoices();
  showRate();
  refreshVideoAssociation();

  if ("speechSynthesis" in window) {
    speechSynthesis.onvoiceschanged = refreshVoices;
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
});


// ══════════ 4b. VOIX NATURELLE · Edge TTS via GitHub Actions ══════════
const EDGE_REPO = "nadirboumenir-glitch/auto-video-ai";
const EDGE_BY_LANG = {fr: "fr-FR-HenriNeural", en: "en-US-GuyNeural", ar: "ar-SA-HamedNeural", dz: "ar-DZ-IsmaelNeural"};
const edgeSign = n => (n >= 0 ? "+" : "-") + Math.abs(n);

function syncEdgeVoice() {
  const lang = $("script-lang") && $("script-lang").value;
  if (EDGE_BY_LANG[lang]) $("edge-voice").value = EDGE_BY_LANG[lang];
}
if ($("script-lang")) $("script-lang").addEventListener("change", syncEdgeVoice);
syncEdgeVoice();

function requestEdgeVoice() {
  const text = $("script-output").value.trim();
  if (!text) { $("edge-status").textContent = "Génère ou écris d'abord un script."; return; }
  if (text.length > 3000) { $("edge-status").textContent = "Script trop long (max 3000 caractères)."; return; }
  const id = String(Date.now());
  const rate = edgeSign(Math.round((Number($("voice-rate").value) - 1) * 100)) + "%";
  const pitch = edgeSign(Math.round((Number($("voice-pitch").value) - 1) * 100)) + "Hz";
  const body = "voice: " + $("edge-voice").value + "\nrate: " + rate + "\npitch: " + pitch + "\nid: " + id + "\n---\n" + text;
  const url = "https://github.com/" + EDGE_REPO + "/issues/new?title=" + encodeURIComponent("[VOIX] " + id) + "&body=" + encodeURIComponent(body);
  if (url.length > 7500) { $("edge-status").textContent = "Script trop long pour cette méthode (environ 1 200 caractères arabes, 2 500 latins). Raccourcis-le."; return; }
  try { localStorage.setItem("avai.edgeId", id); } catch (e) {}
  $("edge-status").textContent = "Demande prête (n° " + id + "). Touche « Submit new issue » dans GitHub, puis reviens ici après 2 à 3 minutes.";
  window.open(url, "_blank", "noopener");
}

async function fetchEdgeVoice() {
  let id = null;
  try { id = localStorage.getItem("avai.edgeId"); } catch (e) {}
  if (!id) { $("edge-status").textContent = "Aucune demande en cours. Commence par l'étape 1."; return; }
  $("edge-status").textContent = "Recherche du MP3...";
  try {
    const mp3 = await fetch("./voices/" + id + ".mp3?t=" + Date.now(), {cache: "no-store"});
    if (!mp3.ok) { $("edge-status").textContent = "Pas encore prêt. Vérifie que l'issue a bien été envoyée, puis réessaie dans 1 à 2 minutes."; return; }
    const mp3Url = URL.createObjectURL(await mp3.blob());
    const player = $("edge-player");
    player.src = mp3Url; player.hidden = false;
    const a = $("edge-mp3"); a.href = mp3Url; a.download = "narration-" + id + ".mp3"; a.hidden = false;
    const srt = await fetch("./voices/" + id + ".srt?t=" + Date.now(), {cache: "no-store"});
    if (srt.ok) {
      const b = $("edge-srt");
      b.href = URL.createObjectURL(new Blob([await srt.text()], {type: "application/x-subrip"}));
      b.download = "sous-titres-" + id + ".srt"; b.hidden = false;
    }
    $("edge-status").textContent = "MP3 prêt.";
  } catch (e) {
    $("edge-status").textContent = "Impossible de récupérer le MP3 (connexion ?).";
  }
}
