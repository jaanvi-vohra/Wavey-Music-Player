// =========================================================================
// Wavey — Adaptive Mood Player
// Uses iTunes Search API for beautiful metadata (No Key Required)
// Uses YouTube Data & IFrame API for full song playback! 
// =========================================================================

const YT_API_KEY = "AIzaSyDiy5WlvFLX2HbBucIuOmo_Cc_Udw67ZwY"; 


const ITUNES_BASE = "https://itunes.apple.com";
let ytPlayer = null;
let ytPlayerReady = false;
let progressInterval = null;

// ---------- YouTube IFrame API Setup ----------
function onYouTubeIframeAPIReady() {
  ytPlayer = new YT.Player('yt-player', {
    height: '1',
    width: '1',
    playerVars: { 'autoplay': 1, 'controls': 0, 'playsinline': 1 },
    events: {
      'onReady': () => { ytPlayerReady = true; ytPlayer.setVolume(80); },
      'onStateChange': onPlayerStateChange,
      'onError': onPlayerError
    }
  });
}

function onPlayerError(event) {
  console.warn("YouTube Player error encountered:", event.data);
  $("#loading-spinner").hidden = true;
  toast("Playback unavailable for this track. Trying next...", true);
  next(true);
}

function onPlayerStateChange(event) {
  if (event.data === YT.PlayerState.PLAYING) {
    document.body.classList.add("audio-playing");
    btnPlay.textContent = "⏸";
    $("#loading-spinner").hidden = true;
    startProgressBar();
  } else if (event.data === YT.PlayerState.PAUSED) {
    document.body.classList.remove("audio-playing");
    btnPlay.textContent = "▶";
    stopProgressBar();
  } else if (event.data === YT.PlayerState.ENDED) {
    if (state.repeat !== "one") next(true);
    else playIndex(state.index);
  }
}

// Interrogates YouTube Data API for a clean audio candidate matching metadata
// Interrogates YouTube Data API with a LocalStorage Cache to save Quota Limits
async function getYouTubeVideoId(artist, title) {
  if (YT_API_KEY === "YOUR_YOUTUBE_API_KEY_HERE") {
    toast("Please add your YouTube API Key in script.js to hear full songs!", true);
    return null;
  }

  // 1. Check local cache first to save API quota
  const cacheKey = `wavey_yt_${artist}_${title}`.replace(/\s+/g, '_');
  const cachedId = localStorage.getItem(cacheKey);
  if (cachedId) {
    console.log("Loaded from cache! Saved 100 API quota units.");
    return cachedId;
  }

  // 2. If not in cache, fetch from YouTube API
  const query = encodeURIComponent(`${artist} ${title} official audio`);
  const url = `https://www.googleapis.com/youtube/v3/search?part=id&maxResults=1&q=${query}&type=video&key=${YT_API_KEY}`;
  
  try {
    const res = await fetch(url);
    const data = await res.json();
    
    // Check if YouTube threw a quota error
    if (data.error) {
      console.error("YouTube API Error:", data.error.message);
      if (data.error.errors[0].reason === "quotaExceeded") {
        toast("Daily API limit reached. Try again tomorrow.", true);
      }
      return null;
    }

    if (data.items && data.items.length > 0) {
      const videoId = data.items[0].id.videoId;
      // 3. Save the new ID to the cache for future playback
      localStorage.setItem(cacheKey, videoId);
      return videoId;
    }
  } catch (err) {
    console.error("YouTube Fetch Error:", err);
  }
  return null;
}
// ---------- iTunes Catalog Query Handlers ----------
async function fetchApple(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Network error reaching Apple Music");
  return res.json();
}

const appleSearch = (q, limit = 20) => fetchApple(`${ITUNES_BASE}/search?term=${encodeURIComponent(q)}&entity=song&limit=${limit}`);
const PLACEHOLDER_ART = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Crect width='300' height='300' fill='%234A403A'/%3E%3C/svg%3E";

function normTrack(d) {
  if (!d) return null;
  return {
    id: d.trackId,
    title: d.trackName || "Untitled",
    artist: d.artistName || "Unknown artist",
    art: d.artworkUrl100 ? d.artworkUrl100.replace('100x100bb', '300x300bb') : PLACEHOLDER_ART,
  };
}

// ---------- Mood Engine Dataset ----------
const MOODS = {
  cozy: {
    bg: "#2A2421", surface: "#38302C", surface2: "#4A403A", surface3: "#5C514B", text: "#F4EBE1", textMuted: "#D1C4BA", accent: "#D97742", accentInk: "#FFE9DB",
    query: "acoustic chill cafe", label: "Cozy Acoustics"
  },
  joyful: {
    bg: "#3B2620", surface: "#4A3229", surface2: "#614136", surface3: "#785346", text: "#FFF0E6", textMuted: "#E6C9BA", accent: "#F29C38", accentInk: "#4A2B0F",
    query: "happy pop upbeat hits", label: "Joyful Anthems"
  },
  sad: {
    bg: "#1C2026", surface: "#262B33", surface2: "#353C47", surface3: "#464F5C", text: "#E2E8F0", textMuted: "#94A3B8", accent: "#7E9BBD", accentInk: "#0F172A",
    query: "sad melancholy cinematic piano", label: "In Your Feelings"
  },
  chill: {
    bg: "#1E2922", surface: "#28362D", surface2: "#37473C", surface3: "#4A5E4F", text: "#E8F0EA", textMuted: "#A3B8A9", accent: "#72A37E", accentInk: "#0D2114",
    query: "lofi hip hop chill beats relaxation", label: "Chill Vibes"
  }
};

function applyMood(moodKey) {
  const m = MOODS[moodKey];
  const root = document.documentElement;
  root.style.setProperty('--bg', m.bg);
  root.style.setProperty('--surface', m.surface);
  root.style.setProperty('--surface-2', m.surface2);
  root.style.setProperty('--surface-3', m.surface3);
  root.style.setProperty('--text', m.text);
  root.style.setProperty('--text-muted', m.textMuted);
  root.style.setProperty('--accent', m.accent);
  root.style.setProperty('--accent-ink', m.accentInk);
  document.getElementById("theme-meta").content = m.bg;
  
  document.querySelectorAll(".mood-btn").forEach(btn => btn.classList.toggle("active", btn.dataset.mood === moodKey));
  if (state.navView === "home") renderHome(m);
}

// ---------- Application State Memory ----------
const state = {
  navView: "home",
  view: "home",
  listTitle: "",
  tracks: [],
  index: -1,
  repeat: "off",
  shuffle: false,
  liked: JSON.parse(localStorage.getItem("wavey_liked_v4")) || [],
  currentMood: "cozy"
};

const $ = (s) => document.querySelector(s);
const content = $("#content");
const search = $("#search");
const searchClear = $("#search-clear");
const btnPlay = $("#btn-play");
const btnPrev = $("#btn-prev");
const btnNext = $("#btn-next");
const btnRepeat = $("#btn-repeat");
const btnShuffle = $("#btn-shuffle");
const btnLike = $("#btn-like");
const btnMute = $("#btn-mute");
const seek = $("#seek");
const volume = $("#volume");
const tCur = $("#t-current");
const tTot = $("#t-total");
const npArt = $("#np-art");
const npTitle = $("#np-title");
const npArtist = $("#np-artist");
const toastEl = $("#toast");

// ---------- Audio Utilities ----------
function fmt(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
function escapeHtml(s = "") { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

let toastTimer;
function toast(msg, isError = false) {
  clearTimeout(toastTimer);
  toastEl.textContent = msg;
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add("show"));
  toastTimer = setTimeout(() => { toastEl.classList.remove("show"); setTimeout(() => { toastEl.hidden = true; }, 300); }, 3000);
}
function setFill(el) {
  const min = Number(el.min) || 0, max = Number(el.max) || 100, val = Number(el.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  el.style.setProperty("--fill", `${pct}%`);
}
function isLiked(id) { return state.liked.some((t) => t.id == id); }

// ---------- View Composition Engines ----------
function trackRowHtml(t, i) {
  const liked = isLiked(t.id);
  const playing = i === state.index;
  return `
    <li class="track${playing ? " playing" : ""}" data-i="${i}">
      <img src="${t.art}" alt="" loading="lazy" />
      <div class="meta">
        <div class="title-row">
          <span class="title">${escapeHtml(t.title)}</span>
          ${playing ? '<span class="eq" aria-hidden="true"><i></i><i></i></span>' : ""}
        </div>
        <div class="artist">${escapeHtml(t.artist)}</div>
      </div>
      <button class="icon-action like ${liked ? "liked" : ""}" data-action="like" data-i="${i}">♥</button>
    </li>`;
}

function renderListView() {
  if (!state.tracks.length) {
    content.innerHTML = `<div class="empty-state"><div class="icon">✨</div><h3>Nothing here</h3></div>`;
    return;
  }
  content.innerHTML = `
    <div class="list-header"><h2>${escapeHtml(state.listTitle)}</h2></div>
    <ul class="tracklist">${state.tracks.map(trackRowHtml).join("")}</ul>`;
}

const trackRowData = {};
async function renderHome(moodObj = MOODS[state.currentMood]) {
  state.view = "home";
  content.innerHTML = `<div class="loader" style="margin:40px auto; display:block; width:30px; height:30px;"></div>`;
  
  try {
    let html = "";
    const hitsRes = await appleSearch("top 40 global hits", 12);
    const chartTracks = (hitsRes.results || []).map(normTrack).filter(Boolean);
    
    const moodRes = await appleSearch(moodObj.query, 12);
    const moodTracks = (moodRes.results || []).map(normTrack).filter(Boolean);

    if (moodTracks.length) {
      html += rowHtml(moodObj.label, moodTracks);
      trackRowData[moodObj.label] = moodTracks;
    }
    if (chartTracks.length) {
      html += rowHtml("Trending Now", chartTracks);
      trackRowData["Trending Now"] = chartTracks;
    }

    content.innerHTML = html;
  } catch (err) {
    content.innerHTML = `<div class="empty-state"><h3>Connection Error</h3><p>Couldn't load music.</p></div>`;
  }
}

function rowHtml(title, tracks) {
  return `
    <section class="row" data-row-key="${escapeHtml(title)}">
      <div class="row-head"><h2>${escapeHtml(title)}</h2></div>
      <div class="row-scroll">
        ${tracks.map((t, i) => `
          <button class="card" data-action="play-row" data-row="${escapeHtml(title)}" data-i="${i}">
            <div class="card-art">
              <img src="${t.art}" alt="" loading="lazy" />
              <span class="card-play" aria-hidden="true">▶</span>
            </div>
            <div class="card-title">${escapeHtml(t.title)}</div>
            <div class="card-sub">${escapeHtml(t.artist)}</div>
          </button>`).join("")}
      </div>
    </section>`;
}

async function runSearch(q) {
  state.view = "search";
  content.innerHTML = `<div class="loader" style="margin:40px auto; display:block; width:30px; height:30px;"></div>`;
  try {
    const res = await appleSearch(q, 30);
    state.tracks = (res.results || []).map(normTrack).filter(Boolean);
    state.index = -1;
    state.listTitle = `Results for "${q}"`;
    renderListView();
  } catch (err) {
    toast("Search failed. Try again.", true);
  }
}

function renderLiked() {
  state.view = "list-liked";
  state.tracks = state.liked;
  state.index = -1;
  state.listTitle = "Liked Songs";
  renderListView();
}

// ---------- Core Engine Synchronization ----------
async function playQueue(tracks, startIndex) {
  state.tracks = tracks;
  playIndex(startIndex);
}

async function playIndex(i) {
  if (i < 0 || i >= state.tracks.length) return;
  
  if (!ytPlayerReady) {
    toast("YouTube player isn't ready. Make sure you're using Live Server!", true);
    return;
  }
  
  state.index = i;
  const t = state.tracks[i];
  
  npArt.src = t.art;
  npTitle.textContent = t.title;
  npArtist.textContent = t.artist;
  btnLike.classList.toggle("liked", isLiked(t.id));
  document.title = `${t.title} - ${t.artist} | Wavey`;
  
  $("#loading-spinner").removeAttribute("hidden");
  refreshCurrentView();

  const videoId = await getYouTubeVideoId(t.artist, t.title);
  if (videoId) {
    ytPlayer.loadVideoById(videoId);
  } else {
    $("#loading-spinner").setAttribute("hidden", "");
    toast("Audio stream not found.", true);
    next(true);
  }
}

function refreshCurrentView() {
  if (state.view === "home") {
      const activeRows = document.querySelectorAll(".track.playing");
      activeRows.forEach(el => el.classList.remove("playing"));
  } else {
      renderListView();
  }
}

function togglePlay() {
  if (!ytPlayerReady) return;
  const ytState = ytPlayer.getPlayerState();
  if (ytState === YT.PlayerState.PLAYING) {
    ytPlayer.pauseVideo();
  } else {
    ytPlayer.playVideo();
  }
}

function next(auto = false) {
  if (!state.tracks.length) return;
  if (state.shuffle) {
    let n;
    do { n = Math.floor(Math.random() * state.tracks.length); } while (n === state.index && state.tracks.length > 1);
    playIndex(n); return;
  }
  const n = state.index + 1;
  if (n >= state.tracks.length) {
    if (state.repeat === "all") playIndex(0);
    else if (auto && ytPlayerReady) ytPlayer.stopVideo();
  } else playIndex(n);
}

function prev() {
  if (ytPlayerReady && ytPlayer.getCurrentTime() > 3) { ytPlayer.seekTo(0); return; }
  if (state.index > 0) playIndex(state.index - 1);
  else if (state.repeat === "all") playIndex(state.tracks.length - 1);
}

function toggleLikeTrack(t) {
  const wasLiked = isLiked(t.id);
  if (wasLiked) state.liked = state.liked.filter((x) => x.id != t.id);
  else state.liked = [t, ...state.liked];
  localStorage.setItem("wavey_liked_v4", JSON.stringify(state.liked));
  
  toast(wasLiked ? `Removed from Liked Songs` : `Saved to Liked Songs`);
  
  if (state.index >= 0 && state.tracks[state.index] && state.tracks[state.index].id == t.id) {
    btnLike.classList.toggle("liked", isLiked(t.id));
  }
  if (state.navView === "liked" && state.view === "list-liked") renderLiked();
  else refreshCurrentView();
}

function startProgressBar() {
  clearInterval(progressInterval);
  const duration = ytPlayer.getDuration();
  seek.max = duration;
  tTot.textContent = fmt(duration);
  
  progressInterval = setInterval(() => {
    if (!seek.matches(":active")) {
      const current = ytPlayer.getCurrentTime();
      seek.value = current;
      tCur.textContent = fmt(current);
      setFill(seek);
    }
  }, 500);
}

function stopProgressBar() {
  clearInterval(progressInterval);
}

// ---------- Event Integration Hooks ----------
seek.addEventListener("input", () => {
  const val = Number(seek.value);
  tCur.textContent = fmt(val);
  setFill(seek);
});
seek.addEventListener("change", () => {
  if (ytPlayerReady) ytPlayer.seekTo(Number(seek.value), true);
});

volume.addEventListener("input", () => {
  const val = Number(volume.value);
  if (ytPlayerReady) {
    ytPlayer.setVolume(val);
    if (val > 0 && ytPlayer.isMuted()) ytPlayer.unMute();
  }
  btnMute.textContent = val === 0 ? "🔇" : val > 50 ? "🔊" : "🔉";
  setFill(volume);
});
setFill(volume);

content.addEventListener("click", (e) => {
  const cardBtn = e.target.closest('[data-action="play-row"]');
  if (cardBtn) {
    const tracks = trackRowData[cardBtn.dataset.row];
    if (tracks) playQueue(tracks, Number(cardBtn.dataset.i));
    return;
  }
  const likeIcon = e.target.closest('[data-action="like"]');
  if (likeIcon) { toggleLikeTrack(state.tracks[Number(likeIcon.dataset.i)]); return; }

  const trackLi = e.target.closest(".track[data-i]");
  if (trackLi) { playIndex(Number(trackLi.dataset.i)); return; }
});

document.querySelector(".mood-grid").addEventListener("click", (e) => {
  const btn = e.target.closest(".mood-btn");
  if (btn) {
    state.currentMood = btn.dataset.mood;
    applyMood(state.currentMood);
  }
});

btnPlay.addEventListener("click", togglePlay);
btnNext.addEventListener("click", () => next(false));
btnPrev.addEventListener("click", prev);
btnShuffle.addEventListener("click", () => {
  state.shuffle = !state.shuffle;
  btnShuffle.classList.toggle("active", state.shuffle);
});
btnRepeat.addEventListener("click", () => {
  state.repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
  btnRepeat.textContent = state.repeat === "one" ? "🔂" : "🔁";
  btnRepeat.classList.toggle("active", state.repeat !== "off");
});
btnLike.addEventListener("click", () => {
  if (state.index >= 0 && state.tracks[state.index]) toggleLikeTrack(state.tracks[state.index]);
});
btnMute.addEventListener("click", () => {
  if (!ytPlayerReady) return;
  if (ytPlayer.isMuted()) {
    ytPlayer.unMute();
    btnMute.textContent = Number(volume.value) > 50 ? "🔊" : "🔉";
  } else {
    ytPlayer.mute();
    btnMute.textContent = "🔇";
  }
});

function goToNavView(view) {
  state.navView = view;
  search.value = "";
  searchClear.hidden = true;
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  if (view === "home") renderHome();
  else if (view === "browse") {
    state.view = "browse";
    content.innerHTML = `<div class="empty-state"><div class="icon">✨</div><h3>Discover Mode</h3><p>Search for any artist or song above.</p></div>`;
  }
  else if (view === "liked") renderLiked();
}
document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => goToNavView(b.dataset.view)));

let searchTimer;
search.addEventListener("input", (e) => {
  const q = e.target.value.trim();
  searchClear.hidden = !q;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (!q) { goToNavView(state.navView); return; }
    runSearch(q);
  }, 500);
});
searchClear.addEventListener("click", () => {
  search.value = "";
  searchClear.hidden = true;
  goToNavView(state.navView);
  search.focus();
});

// ---------- Boot Initialization ----------
applyMood("cozy");
goToNavView("home");