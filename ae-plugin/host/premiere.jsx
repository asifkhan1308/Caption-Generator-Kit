/*
 * Caption Studio Pro: Premiere Pro host script (ExtendScript / ES3).
 * Loaded by the panel when it runs in Premiere Pro. Every function returns a
 * JSON string. Shares csp_json / csp_str with host.jsx (loaded first).
 */

var CSP_TICKS = 254016000000;

function csp_pr_seq() {
  return app.project ? app.project.activeSequence : null;
}

function csp_pr_seconds(t) {
  if (t === null || t === undefined) return 0;
  if (typeof t === "number") return t;
  if (t.seconds !== undefined) return Number(t.seconds);
  return Number(t) / CSP_TICKS;
}

function csp_pr_trackMuted(track) {
  try { return track.isMuted(); } catch (e) { return false; }
}

/** Sequence size, frame rate, length and the audio clips to transcribe. */
function csp_pr_getSequenceInfo() {
  try {
    var seq = csp_pr_seq();
    if (!seq) return csp_json({ ok: false, error: "Open a sequence in the Timeline first." });
    var fps = 30;
    try {
      var tb = Number(seq.timebase);
      if (tb > 0) fps = CSP_TICKS / tb;
    } catch (e1) {}
    var clips = [];
    var tracks = seq.audioTracks;
    for (var t = 0; t < tracks.numTracks; t++) {
      var track = tracks[t];
      if (csp_pr_trackMuted(track)) continue;
      for (var c = 0; c < track.clips.numItems; c++) {
        var clip = track.clips[c];
        var path = "";
        try { path = clip.projectItem ? clip.projectItem.getMediaPath() : ""; } catch (e2) {}
        if (!path) continue;
        var speed = 1;
        try { speed = clip.getSpeed() || 1; } catch (e3) {}
        clips.push({
          path: path,
          start: csp_pr_seconds(clip.start),
          end: csp_pr_seconds(clip.end),
          inPoint: csp_pr_seconds(clip.inPoint),
          speed: speed,
          track: t
        });
      }
    }
    var projectPath = "";
    try { projectPath = app.project.path || ""; } catch (e4) {}
    return csp_json({
      ok: true,
      name: seq.name,
      width: Number(seq.frameSizeHorizontal) || 1920,
      height: Number(seq.frameSizeVertical) || 1080,
      fps: Math.round(fps * 1000) / 1000,
      duration: csp_pr_seconds(seq.end),
      audioClips: clips,
      projectPath: projectPath
    });
  } catch (e) {
    return csp_json({ ok: false, error: e.toString() });
  }
}

/** Finds or makes the "Caption Studio" bin. */
function csp_pr_bin() {
  var root = app.project.rootItem;
  for (var i = 0; i < root.children.numItems; i++) {
    var it = root.children[i];
    if (it.name === "Caption Studio" && it.type === 2) return it;
  }
  return root.createBin("Caption Studio");
}

/** Finds a project item in a bin by media path, or by name as a fallback. */
function csp_pr_findItem(bin, path, name) {
  var norm = function (p) { return String(p).replace(/\\/g, "/").toLowerCase(); };
  var byName = null;
  for (var i = bin.children.numItems - 1; i >= 0; i--) {
    var it = bin.children[i];
    var mp = "";
    try { mp = it.getMediaPath(); } catch (e) {}
    if (mp && norm(mp) === norm(path)) return it;
    if (!byName && name && it.name === name) byName = it;
  }
  return byName;
}

function csp_pr_import(path, asStills) {
  var bin = csp_pr_bin();
  var name = new File(path).name;
  app.project.importFiles([path], true, bin, !!asStills);
  var item = csp_pr_findItem(bin, path, decodeURI(name));
  if (!item) throw new Error("Premiere Pro didn't import " + decodeURI(name) + ".");
  return item;
}

function csp_pr_time(seconds) {
  var t = new Time();
  t.seconds = seconds;
  return t;
}

/** True when no clip on the track overlaps [from, to). */
function csp_pr_trackFree(track, from, to) {
  for (var i = 0; i < track.clips.numItems; i++) {
    var c = track.clips[i];
    if (csp_pr_seconds(c.start) < to && csp_pr_seconds(c.end) > from) return false;
  }
  return true;
}

/**
 * Picks the lowest empty track above every used one, so nothing is ever
 * overwritten; adds a track (QE DOM) when every track is in use.
 */
function csp_pr_freeTrack(tracks, from, to, video) {
  var highestUsed = -1;
  for (var i = 0; i < tracks.numTracks; i++) {
    if (!csp_pr_trackFree(tracks[i], from, to)) highestUsed = i;
  }
  if (highestUsed + 1 < tracks.numTracks) return tracks[highestUsed + 1];
  try {
    app.enableQE();
    var qs = qe.project.getActiveSequence();
    if (video) qs.addTracks(1, tracks.numTracks, 0);
    else qs.addTracks(0, 0, 1, 1, tracks.numTracks);
  } catch (e) {}
  if (tracks.numTracks > highestUsed + 1) return tracks[highestUsed + 1];
  throw new Error("Every " + (video ? "video" : "audio") + " track is in use. Add an empty track and try again.");
}

/** Imports an SRT file and adds it as an editable caption track. */
function csp_pr_addCaptionTrack(srtPath) {
  try {
    var seq = csp_pr_seq();
    if (!seq) return csp_json({ ok: false, error: "Open a sequence in the Timeline first." });
    var item = csp_pr_import(srtPath, false);
    if (typeof seq.createCaptionTrack !== "function") {
      return csp_json({ ok: false, error: "This Premiere Pro version can't add caption tracks from scripts. The SRT is in the Caption Studio bin: drag it onto the timeline." });
    }
    var fmt = typeof Sequence !== "undefined" && Sequence.CAPTION_FORMAT_SUBTITLE !== undefined ? Sequence.CAPTION_FORMAT_SUBTITLE : undefined;
    var ok = fmt !== undefined ? seq.createCaptionTrack(item, 0, fmt) : seq.createCaptionTrack(item, 0);
    return csp_json({ ok: ok !== false });
  } catch (e) {
    return csp_json({ ok: false, error: e.message || e.toString() });
  }
}

/**
 * Imports one numbered PNG sequence per caption (transparent, animated) and
 * places them all on one free video track. `clipsJson` is
 * [{ first: firstFramePath, start: seconds }]. One clip per caption keeps the
 * files small (no blank frames) and lets editors move or delete captions.
 */
function csp_pr_placeOverlays(clipsJson, fps) {
  try {
    var seq = csp_pr_seq();
    if (!seq) return csp_json({ ok: false, error: "Open a sequence in the Timeline first." });
    var clips = eval("(" + clipsJson + ")");
    if (!clips.length) return csp_json({ ok: true, count: 0, track: 0 });
    var from = clips[0].start, to = 0;
    for (var i = 0; i < clips.length; i++) {
      if (clips[i].start < from) from = clips[i].start;
      if (clips[i].start + clips[i].duration > to) to = clips[i].start + clips[i].duration;
    }
    var track = csp_pr_freeTrack(seq.videoTracks, from, to, true);
    for (var j = 0; j < clips.length; j++) {
      var item = csp_pr_import(clips[j].first, true);
      try { item.setOverrideFrameRate(fps); } catch (e1) {}
      track.overwriteClip(item, csp_pr_time(clips[j].start));
    }
    var idx = 0;
    for (var k = 0; k < seq.videoTracks.numTracks; k++) if (seq.videoTracks[k] === track) idx = k;
    return csp_json({ ok: true, track: idx + 1, count: clips.length });
  } catch (e) {
    return csp_json({ ok: false, error: e.message || e.toString() });
  }
}

/** One overlay clip (kept for older panels). */
function csp_pr_placeOverlay(firstFramePath, fps, start, duration) {
  return csp_pr_placeOverlays(csp_json([{ first: firstFramePath, start: start, duration: duration }]), fps);
}

/** Places one sound-effect file at each time (seconds) on a free audio track. */
function csp_pr_placeSfx(wavPath, timesJson) {
  try {
    var seq = csp_pr_seq();
    if (!seq) return csp_json({ ok: false, error: "Open a sequence in the Timeline first." });
    var times = eval("(" + timesJson + ")");
    if (!times.length) return csp_json({ ok: true, count: 0 });
    var item = csp_pr_import(wavPath, false);
    var track = csp_pr_freeTrack(seq.audioTracks, times[0], times[times.length - 1] + 1, false);
    for (var i = 0; i < times.length; i++) track.overwriteClip(item, csp_pr_time(times[i]));
    return csp_json({ ok: true, count: times.length });
  } catch (e) {
    return csp_json({ ok: false, error: e.message || e.toString() });
  }
}
