"use strict";
const $ = id => document.getElementById(id);
const say = t => $("status").textContent = t;
const STYLES = "Documentaire,Énergique,Émotionnel,Conversationnel,Mystérieux,Motivation,Publicitaire,Éducatif,Humoristique,Relaxant,Journalistique,Breaking news,Storytelling,Aventure,Épique et cinématique,Science-fiction,Horreur et suspense,Historique,Luxe et prestige,Sportif,Enthousiaste,Sérieux et institutionnel,Enfantin et ludique,ASMR,Chuchoté,Bande-annonce,Débat et interview,Podcast,Naturel".split(",");
const HOOKS = {
  fr: ["Que cache vraiment {s} ?","{s} : tu ne t’y attendais pas.","Et toi, que penses-tu de {s} ?","{s} : avant et après.","3, 2, 1 : voici {s}.","Regarde bien : {s}.","L’histoire de {s} n’est pas finie.","Un fait à connaître sur {s}.","Peux-tu répondre à cette question sur {s} ?","Ce qu’on dit peu sur {s}.","L’erreur à éviter avec {s}.","{s} : un moment qui touche."],
  en: ["What is really behind {s}?","{s}: you may not expect this.","What do you think about {s}?","Here is what you should know about {s}."],
  ar: ["ماذا يخفي {s}؟","{s}: ربما لم تتوقع هذا.","ما رأيك في {s}؟","إليك ما يجب معرفته عن {s}."],
  dz: ["واش مخبي {s}؟","{s}: ما كنتش تستناها.","واش رايك في {s}؟","هاك واش لازم تعرف على {s}."]
};
const CTA = {fr:"Donne ton avis en commentaire.",en:"Share your view in the comments.",ar:"شاركنا رأيك في التعليقات.",dz:"خلي رايك في التعليقات."};
const VOICES = {fr:["fr-FR-HenriNeural","fr-FR-DeniseNeural"],en:["en-US-GuyNeural","en-US-JennyNeural"],ar:["ar-SA-HamedNeural","ar-SA-ZariyahNeural"],dz:["ar-DZ-IsmaelNeural","ar-DZ-AminaNeural"]};
let images = [], media = [], narration = null, limit = 20, busy = false;
const FIELDS = ["topic","facts","lang","duration","format","platform","style","gender","hook","script","source"];
const snapshot = () => FIELDS.map(i => [i, $(i).value]);

const save = () => { try { localStorage.setItem("avs.draft", JSON.stringify(snapshot())); } catch {} };
const sentences = () => ($("script").value.match(/[^.!?؟\n]+[.!?؟]?/g) || []).map(s => s.trim()).filter(Boolean);
function cues() {
  const list = sentences(), total = list.join("").length || 1, length = +$("duration").value;
  let t = 0;
  return list.map(text => { const start = t; t += length * text.length / total; return {start, end: t, text}; });
}
function download(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function button(parent, label, action) {
  const b = document.createElement("button"); b.className = "alt"; b.textContent = label; b.onclick = action; parent.append(b, " "); return b;
}

async function load(file) {
  if (!file.type.startsWith("video/")) return createImageBitmap(file);
  const video = document.createElement("video");
  video.muted = true; video.loop = true; video.playsInline = true; video.preload = "auto";
  await new Promise((ok, fail) => { video.onloadeddata = ok; video.onerror = () => fail(new Error("vidéo illisible")); video.src = URL.createObjectURL(file); });
  return video;
}
const pauseClips = () => images.forEach(v => v.pause?.());
async function addMedia(files) {
  const loaded = await Promise.all(files.map(load));
  media.push(...files); images.push(...loaded);
  $("count").textContent = images.length + " visuel(s) dans le montage."; resize(); checks();
}
async function fromPexels(q, key) {
  const shape = {"9:16": "portrait", "16:9": "landscape", "1:1": "square"}[$("format").value];
  const response = await fetch("https://api.pexels.com/v1/videos/search?" + new URLSearchParams({query: q, per_page: 12, orientation: shape}), {headers: {Authorization: key}});
  if (!response.ok) throw new Error("Pexels : erreur " + response.status + " (vérifie la clé)");
  return (await response.json()).videos.flatMap(v => {
    const files = v.video_files.filter(f => f.file_type === "video/mp4" && Math.min(f.width, f.height) <= 1080).sort((x, y) => y.width * y.height - x.width * x.height);
    return files.length ? [{name: "pexels-" + v.id + ".mp4", url: files[0].link, poster: v.image, author: v.user.name, page: v.url, license: "Licence Pexels"}] : [];
  });
}
async function fromPixabay(q, key) {
  const cacheKey = "avs.pixabay." + q.toLowerCase();
  let data;
  try { const c = JSON.parse(localStorage.getItem(cacheKey)); if (Date.now() - c.time < 864e5) data = c.data; } catch {}
  if (!data) {
    const response = await fetch("https://pixabay.com/api/videos/?" + new URLSearchParams({key, q: q.slice(0, 100), per_page: 12, safesearch: true}));
    if (!response.ok) throw new Error("Pixabay : erreur " + response.status + " (vérifie la clé)");
    data = await response.json();
    try { localStorage.setItem(cacheKey, JSON.stringify({time: Date.now(), data})); } catch {}
  }
  return data.hits.flatMap(v => {
    const file = v.videos.medium?.url ? v.videos.medium : v.videos.small;
    return file?.url ? [{name: "pixabay-" + v.id + ".mp4", url: file.url, poster: file.thumbnail, author: v.user, page: v.pageURL, license: "Licence Pixabay"}] : [];
  });
}
function clipCard(clip) {
  const card = document.createElement("article"), video = document.createElement("video"), credit = document.createElement("a");
  video.controls = true; video.playsInline = true; video.preload = "none"; video.poster = clip.poster || ""; video.src = clip.url; video.style.width = "100%";
  credit.href = clip.page; credit.target = "_blank"; credit.rel = "noopener"; credit.textContent = clip.author + " · " + clip.license;
  const add = button(card, "Ajouter", async () => {
    add.disabled = true; say("Téléchargement du clip…");
    try {
      const response = await fetch(clip.url);
      if (!response.ok) throw new Error("code " + response.status);
      const blob = await response.blob();
      if (blob.size > 80e6) throw new Error("clip trop lourd");
      await addMedia([new File([blob], clip.name, {type: "video/mp4"})]);
      $("source").value += `${clip.name} — ${clip.author}, ${clip.license}, ${clip.page} (vérifié le ${new Date().toLocaleDateString("fr-FR")}); `;
      $("rights").checked = false; save(); checks(); say("Clip ajouté. Confirme les droits.");
    } catch (e) { add.disabled = false; say("Clip non ajouté : " + e.message); }
  });
  card.prepend(video, credit);
  return card;
}
async function findClips() {
  const q = $("query").value.trim() || $("topic").value.trim() || "football";
  const sources = [["pexels", fromPexels], ["pixabay", fromPixabay]].filter(([id]) => $(id).value.trim());
  if (!sources.length) { $("results").textContent = "Colle au moins une clé gratuite pour afficher les vidéos."; return; }
  $("results").textContent = "Recherche…";
  const answers = await Promise.allSettled(sources.map(([id, search]) => search(q, $(id).value.trim())));
  const cards = answers.flatMap(r => r.value || []).map(clipCard);
  const errors = answers.filter(r => r.status === "rejected").map(r => r.reason.message);
  $("results").replaceChildren(...cards);
  if (errors.length) $("results").append(errors.join(" · "));
  else if (!cards.length) $("results").textContent = "Aucune vidéo trouvée. Essaie d’autres mots, en anglais.";
}
function draw(time) {
  const c = $("canvas"), x = c.getContext("2d"), {width: w, height: h} = c, length = +$("duration").value;
  x.fillStyle = "#000"; x.fillRect(0, 0, w, h);
  if (images.length) {
    const step = length / images.length, i = Math.min(images.length - 1, Math.floor(time / step)), img = images[i];
    images.forEach((v, n) => { if (n !== i) v.pause?.(); });
    if (busy && img.paused) img.play().catch(() => {});
    const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height;
    const k = Math.max(w / iw, h / ih) * (img.play ? 1 : 1 + .08 * (time % step) / step);
    x.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
  }
  const cue = cues().find(q => time < q.end);
  if (!cue) return;
  x.font = "bold 38px system-ui"; x.textAlign = "center"; x.direction = /[\u0600-\u06ff]/.test(cue.text) ? "rtl" : "ltr";
  const lines = [""];
  for (const word of cue.text.split(/\s+/)) {
    const i = lines.length - 1, next = (lines[i] + " " + word).trim();
    if (lines[i] && x.measureText(next).width > w - 80) lines.push(word); else lines[i] = next;
  }
  lines.forEach((line, i) => {
    const y = h * .82 + (i - lines.length / 2) * 48;
    x.lineWidth = 8; x.strokeStyle = "#000"; x.strokeText(line, w / 2, y); x.fillStyle = "#fff"; x.fillText(line, w / 2, y);
  });
}
function checks() {
  const list = [["Visuels ajoutés", images.length], ["Scénario", sentences().length], ["Accroche choisie", $("hook").value.trim()], ["Audio présent ou muet voulu", narration || $("mute").checked], ["Droits confirmés", $("rights").checked]];
  $("checks").replaceChildren(...list.map(([t, ok]) => Object.assign(document.createElement("li"), {textContent: (ok ? "✅ " : "❌ ") + t})));
  return list.every(q => q[1]);
}

function srtText() {
  const stamp = s => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace(".", ",");
  return cues().map((q, i) => `${i + 1}\n${stamp(q.start)} --> ${stamp(q.end)}\n${q.text}\n`).join("\n");
}
function thumbnail() {
  draw(0);
  const small = document.createElement("canvas"), big = $("canvas");
  small.width = 240; small.height = Math.round(240 * big.height / big.width);
  small.getContext("2d").drawImage(big, 0, 0, small.width, small.height);
  return small.toDataURL("image/jpeg", .7);
}
async function edit(v) {
  v.project.forEach(([i, value]) => $(i).value = value);
  media = v.media || []; narration = v.narration || null;
  const files = media; media = []; images = []; await addMedia(files);
  $("images").value = ""; $("audio").value = ""; $("mute").checked = !narration; $("rights").checked = false;
  resize(); save(); checks(); show("create"); say("Projet rouvert avec ses images et son audio.");
}
async function render(record) {
  if (busy) return;
  const length = +$("duration").value;
  if (!(length >= 5 && length <= 180)) return say("Choisis une durée de 5 à 180 secondes.");
  if (record && !checks()) return say("Corrige les points marqués ❌.");
  if (record && !window.MediaRecorder) return say("Ce navigateur ne permet pas la création vidéo.");
  busy = true;
  let ctx, recorder, chunks = [];
  try {
    if (record) {
      const stream = $("canvas").captureStream(30), file = narration;
      let source;
      if (file && !$("mute").checked) {
        ctx = new AudioContext(); await ctx.resume();
        const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
        if (buffer.duration > length + .5) throw new Error("l’audio dure " + Math.ceil(buffer.duration) + " s : augmente la durée");
        const out = ctx.createMediaStreamDestination();
        source = ctx.createBufferSource(); source.buffer = buffer; source.connect(out);
        stream.addTrack(out.stream.getAudioTracks()[0]);
      }
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = e => chunks.push(e.data);
      recorder.start(1000); source?.start();
    }
    const begin = performance.now();
    await new Promise(done => (function frame() {
      const t = (performance.now() - begin) / 1000;
      draw(Math.min(t, length));
      say((record ? "Création " : "Aperçu ") + Math.min(100, Math.round(t / length * 100)) + " % (garde l’écran allumé)");
      t < length ? requestAnimationFrame(frame) : done();
    })());
    if (record) {
      await new Promise(done => { recorder.onstop = done; recorder.stop(); });
      const blob = new Blob(chunks, {type: recorder.mimeType});
      if (!blob.size) throw new Error("fichier vide");
      await db("readwrite", s => s.add({title: $("topic").value || "Sans titre", platform: $("platform").value, status: "Brouillon", source: $("source").value, project: snapshot(), media, narration, srt: srtText(), thumb: thumbnail(), date: Date.now(), blob}));
      say("Vidéo enregistrée dans l’onglet Vidéos.");
    } else say("Aperçu terminé.");
  } catch (e) { say("Échec : " + e.message); }
  finally { busy = false; ctx?.close(); pauseClips(); }
}

function db(mode, action) {
  return new Promise((ok, fail) => {
    const open = indexedDB.open("avs", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("videos", {keyPath: "id", autoIncrement: true});
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("videos", mode), request = action(tx.objectStore("videos"));
      tx.oncomplete = () => { open.result.close(); ok(request.result); };
      tx.onabort = tx.onerror = () => fail(tx.error);
    };
  });
}
async function library() {
  const all = (await db("readonly", s => s.getAll())).reverse(), q = $("search").value.toLowerCase();
  const found = all.filter(v => v.title.toLowerCase().includes(q) && (!$("filter").value || v.status === $("filter").value));
  $("list").querySelectorAll("video").forEach(v => URL.revokeObjectURL(v.src));
  $("list").replaceChildren(...found.slice(0, limit).map(v => {
    const el = document.createElement("article"), video = document.createElement("video");
    video.controls = true; video.playsInline = true; video.preload = "metadata"; if (v.thumb) video.poster = v.thumb; video.src = URL.createObjectURL(v.blob);
    el.append(Object.assign(document.createElement("p"), {textContent: v.title + " · " + v.status}), video);
    button(el, "Exporter", () => download(v.blob, "video-" + v.id + (v.blob.type.includes("mp4") ? ".mp4" : ".webm")));
    if (v.project) {
      button(el, "Modifier", () => edit(v).catch(e => alert("Ouverture impossible : " + e.message)));
      button(el, "Sous-titres", () => download(new Blob([v.srt]), "sous-titres-" + v.id + ".srt"));
      button(el, "Traduire (via ton IA)", async () => { try { await navigator.clipboard.writeText("Traduis ces sous-titres en gardant les horodatages. Langue voulue : [à préciser]\n\n" + v.srt); alert("Demande de traduction copiée."); } catch { alert("Copie impossible."); } });
    }
    button(el, "Marquer publiée", async () => { if (confirm("As-tu publié cette vidéo toi-même ?")) { v.status = "Publiée"; await db("readwrite", s => s.put(v)); library(); } });
    button(el, v.status === "Terminée" ? "Repasser en brouillon" : "Marquer terminée", async () => { v.status = v.status === "Terminée" ? "Brouillon" : "Terminée"; await db("readwrite", s => s.put(v)); library(); });
    button(el, "Supprimer", async () => { if (confirm("Supprimer cette vidéo ?")) { await db("readwrite", s => s.delete(v.id)); library(); } });
    return el;
  }));
  $("more").hidden = found.length <= limit;
  $("numbers").textContent = "Vidéos : " + all.length + " · Terminées : " + all.filter(v => v.status === "Terminée").length;
  const old = localStorage.getItem("avai.projects");
  $("old").replaceChildren();
  if (old) button($("old"), "Exporter les anciens packs", () => download(new Blob([old], {type: "application/json"}), "anciens-packs.json"));
}
function show(tab) {
  document.querySelectorAll("section").forEach(s => s.classList.toggle("on", s.id === tab));
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  if (tab !== "create") library().catch(e => $("numbers").textContent = "Bibliothèque indisponible : " + e.message);
}

document.querySelectorAll("nav button").forEach(b => b.onclick = () => show(b.dataset.tab));
STYLES.forEach(s => $("style").add(new Option(s)));
try { JSON.parse(localStorage.getItem("avs.draft") || "[]").forEach(([i, v]) => $(i).value = v); } catch {}
const resize = () => { const [w, h] = {"9:16":[720,1280],"16:9":[1280,720],"1:1":[720,720]}[$("format").value]; Object.assign($("canvas"), {width: w, height: h}); draw(0); };
$("create").addEventListener("input", () => { save(); checks(); });
$("format").onchange = resize;
$("hooksBtn").onclick = () => {
  const topic = $("topic").value.trim();
  if (!topic) return say("Saisis un sujet.");
  $("hooks").replaceChildren();
  HOOKS[$("lang").value].forEach(h => { const text = h.replace("{s}", topic); button($("hooks"), text, () => { $("hook").value = text; save(); checks(); }); });
};
$("scriptBtn").onclick = () => {
  if ($("script").value && !confirm("Remplacer le scénario actuel ?")) return;
  $("script").value = [$("hook").value, $("facts").value, CTA[$("lang").value]].filter(Boolean).join("\n"); save(); checks();
};
$("promptBtn").onclick = async () => {
  const text = `Écris un script de ${$("duration").value} s en ${$("lang").selectedOptions[0].text} (darija algérienne, jamais marocaine, si demandée). Style : ${$("style").value}. Plateforme : ${$("platform").value}. Sujet : ${$("topic").value}. Accroche : ${$("hook").value}. N'utilise que ces faits, sans rien inventer :\n${$("facts").value}`;
  try { await navigator.clipboard.writeText(text); say("Demande copiée."); } catch { $("script").value = text; say("Copie le texte du scénario."); }
};
const voices = () => { $("voice").replaceChildren(new Option("Par défaut", ""), ...speechSynthesis.getVoices().filter(v => /^(fr|en|ar)/.test(v.lang)).map(v => new Option(v.name + " " + v.lang, v.name))); };
if (window.speechSynthesis) { voices(); speechSynthesis.onvoiceschanged = voices; }
$("speak").onclick = () => {
  if (!window.speechSynthesis) return say("Voix indisponible.");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance($("script").value), v = speechSynthesis.getVoices().find(v => v.name === $("voice").value);
  if (v) u.voice = v; else u.lang = {fr:"fr-FR",en:"en-US",ar:"ar-SA",dz:"ar-DZ"}[$("lang").value];
  u.rate = +$("rate").value; u.pitch = +$("pitch").value; speechSynthesis.speak(u);
};
$("edge").onclick = () => {
  const signed = n => (n < 0 ? "-" : "+") + Math.abs(n), id = Date.now(), text = $("script").value.trim();
  const body = `voice: ${VOICES[$("lang").value][$("gender").value]}\nrate: ${signed(Math.round(($("rate").value - 1) * 100))}%\npitch: ${signed(Math.round(($("pitch").value - 1) * 100))}Hz\nid: ${id}\n---\n${text}`;
  const url = "https://github.com/nadirboumenir-glitch/auto-video-ai/issues/new?title=" + encodeURIComponent("[VOIX] " + id) + "&body=" + encodeURIComponent(body);
  if (!text || url.length > 7500) return say("Scénario vide ou trop long.");
  open(url, "_blank", "noopener"); say("Envoie l’issue (publique), puis télécharge voices/" + id + ".mp3 depuis le dépôt.");
};
$("images").onchange = async e => {
  try { await addMedia([...e.target.files]); }
  catch { say("Une image est illisible."); }
  e.target.value = "";
};
$("audio").onchange = e => { narration = e.target.files[0] || null; checks(); };
$("filter").onchange = () => library();
$("find").onclick = findClips;
$("topic").addEventListener("change", findClips);
["pexels", "pixabay"].forEach(id => { try { $(id).value = localStorage.getItem("avs.key." + id) || ""; } catch {} $(id).onchange = () => { try { localStorage.setItem("avs.key." + id, $(id).value.trim()); } catch {} findClips(); }; });
findClips();
$("clear").onclick = () => { pauseClips(); images = []; media = []; $("source").value = ""; $("count").textContent = ""; save(); resize(); checks(); };
$("preview").onclick = () => render(false);
$("render").onclick = () => render(true);
$("srt").onclick = () => download(new Blob([srtText()]), "sous-titres.srt");
$("import").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try { await db("readwrite", s => s.add({title: file.name, status: "Brouillon", date: Date.now(), blob: file})); library(); }
  catch { $("numbers").textContent = "Import impossible (stockage plein ?)."; alert("Import impossible."); }
  e.target.value = "";
};
$("search").oninput = () => library();
$("more").onclick = () => { limit += 20; library(); };
fetch("football-trends.json").then(r => r.json()).then(d => d.stories.forEach(s => $("trends").append(new Option(s.title)))).catch(() => {});
resize(); checks(); show("create");
navigator.serviceWorker?.register("sw.js").catch(() => {});
