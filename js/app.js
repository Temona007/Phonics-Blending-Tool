(function () {
  const words = window.PHONICS_WORDS;
  const speech = window.PhonicsSpeech;
  const track = window.PhonicsTracking;

  let session = track.load() || track.createSession();
  window.__session = session;

  /** @type {"idle"|"iDo"|"weDo"|"youDo"} */
  let mode = "idle";

  let wordIndex = 0;
  let currentWord = null;
  let dragActive = false;
  let blendSpeaking = false;
  let iDoRunning = false;
  let weDoAnswered = false;
  let weDoBound = false;

  const screens = {
    intro: document.getElementById("screen-intro"),
    iDo: document.getElementById("screen-i-do"),
    weDo: document.getElementById("screen-we-do"),
    youDo: document.getElementById("screen-you-do"),
    summary: document.getElementById("screen-summary"),
  };

  const els = {
    phaseLabel: document.getElementById("phase-label"),
    iDoStatus: document.getElementById("i-do-status"),
    weDoStatus: document.getElementById("we-do-status"),
    youDoTarget: document.getElementById("you-do-target"),
    youDoChoices: document.getElementById("you-do-choices"),
    summaryBody: document.getElementById("summary-body"),
  };

  function stripRoot() {
    if (mode === "weDo") return document.getElementById("blend-strip-we");
    return document.getElementById("blend-strip");
  }

  function blendEls() {
    const root = stripRoot();
    if (!root) return null;
    return {
      root,
      track: root.querySelector(".blend-track"),
      dragFill: root.querySelector(".blend-track__fill"),
      dragKnob: root.querySelector(".blend-track__knob"),
      dots: () => [...root.querySelectorAll(".blend-dot")],
      letters: () => [...root.querySelectorAll(".blend-letter")],
    };
  }

  function showScreen(name) {
    Object.entries(screens).forEach(([k, el]) => {
      if (!el) return;
      el.hidden = k !== name;
      el.setAttribute("aria-hidden", k !== name ? "true" : "false");
    });
  }

  function setPhaseBanner(text) {
    if (els.phaseLabel) els.phaseLabel.textContent = text;
  }

  function getPhaseWords() {
    return words.slice(0, 3);
  }

  function setNextButtonsHidden(hidden) {
    document.querySelectorAll(".btn-next-word").forEach((b) => {
      b.hidden = hidden;
    });
  }

  function renderWord(w) {
    currentWord = w;
    const b = blendEls();
    if (!b) return;
    const letterEls = b.letters();
    const dotEls = b.dots();
    w.letters.forEach((L, i) => {
      if (letterEls[i]) {
        letterEls[i].textContent = L;
        letterEls[i].dataset.index = String(i);
      }
      if (dotEls[i]) {
        dotEls[i].dataset.index = String(i);
        dotEls[i].setAttribute("aria-label", `Sound ${i + 1} for letter ${L}`);
      }
    });
    const lastIdx = w.letters.length - 1;
    letterEls.forEach((el, i) => {
      if (i === lastIdx) {
        el.classList.add("blend-letter--hidden");
        el.style.opacity = "0.15";
      } else {
        el.classList.remove("blend-letter--hidden");
        el.style.opacity = "1";
      }
    });
    updateDragVisual(0);
  }

  function updateFinalLetterOpacity(p) {
    const b = blendEls();
    if (!b || !currentWord) return;
    const letterEls = b.letters();
    const lastIdx = currentWord.letters.length - 1;
    const lastEl = letterEls[lastIdx];
    if (!lastEl) return;
    const start = 0.38;
    const end = 0.72;
    let o = 0.15;
    if (p <= start) o = 0.15;
    else if (p >= end) o = 1;
    else o = 0.15 + ((p - start) / (end - start)) * 0.85;
    lastEl.style.opacity = String(o);
    if (o > 0.5) lastEl.classList.remove("blend-letter--hidden");
  }

  function updateDragVisual(p) {
    const b = blendEls();
    if (!b) return;
    if (b.dragFill) b.dragFill.style.transform = `scaleX(${p})`;
    if (b.dragKnob) b.dragKnob.style.left = `calc(${p * 100}% - 14px)`;
    if (b.track) {
      b.track.setAttribute("aria-valuenow", String(Math.round(p * 100)));
    }
    updateFinalLetterOpacity(p);
  }

  function trackRect() {
    const b = blendEls();
    if (!b || !b.track) return { left: 0, width: 0 };
    return b.track.getBoundingClientRect();
  }

  function progressFromClientX(clientX) {
    const r = trackRect();
    const x = Math.min(Math.max(clientX - r.left, 0), r.width);
    return r.width ? x / r.width : 0;
  }

  function bindWeDoInteractionsOnce() {
    if (weDoBound) return;
    weDoBound = true;
    const tr = document.getElementById("blend-track-we");
    if (!tr) return;

    tr.addEventListener("pointerdown", (e) => {
      if (mode !== "weDo" || weDoAnswered) return;
      if (e.target.closest(".blend-dot")) return;
      tr.setPointerCapture(e.pointerId);
      dragActive = true;
      const p = progressFromClientX(e.clientX);
      updateDragVisual(p);
      startContinuousBlend();
      highlightDotForProgress(p);
    });

    tr.addEventListener("pointermove", (e) => {
      if (!dragActive || mode !== "weDo" || weDoAnswered) return;
      const p = progressFromClientX(e.clientX);
      updateDragVisual(p);
      highlightDotForProgress(p);
    });

    tr.addEventListener("pointerup", (e) => {
      if (!dragActive) return;
      dragActive = false;
      try {
        tr.releasePointerCapture(e.pointerId);
      } catch (_) {}
      speech.cancel();
      blendSpeaking = false;
      clearDotHighlights();
      const p = progressFromClientX(e.clientX);
      if (mode === "weDo" && p > 0.65 && !weDoAnswered) {
        weDoAnswered = true;
        afterWeDoBlend();
      }
    });

    tr.addEventListener("pointercancel", () => {
      dragActive = false;
      speech.cancel();
      blendSpeaking = false;
      clearDotHighlights();
    });

    document.getElementById("screen-we-do")?.addEventListener("click", (e) => {
      const dot = e.target.closest(".blend-dot");
      if (!dot || mode !== "weDo" || weDoAnswered) return;
      e.stopPropagation();
      const i = Number(dot.dataset.index);
      tapPhoneme(i);
    });
  }

  function highlightDotForProgress(p) {
    const b = blendEls();
    if (!b || !currentWord) return;
    const n = currentWord.phonemes.length;
    const idx = Math.min(Math.floor(p * n), n - 1);
    b.dots().forEach((d, i) => {
      d.classList.toggle("blend-dot--hot", i === idx);
    });
  }

  function clearDotHighlights() {
    const b = blendEls();
    if (!b) return;
    b.dots().forEach((d) => d.classList.remove("blend-dot--hot", "blend-dot--pulse"));
  }

  function startContinuousBlend() {
    if (blendSpeaking || !currentWord) return;
    blendSpeaking = true;
    speech.speakBlendWord(currentWord.word, 0.52);
  }

  function tapPhoneme(i) {
    if (!currentWord || i < 0) return;
    speech.cancel();
    const b = blendEls();
    if (!b) return;
    const text = currentWord.phonemes[i];
    b.dots().forEach((d, j) => d.classList.toggle("blend-dot--pulse", j === i));
    speech.speak(text, { rate: 0.75 }).then(() => {
      b.dots().forEach((d) => d.classList.remove("blend-dot--pulse"));
    });
  }

  async function afterWeDoBlend() {
    if (els.weDoStatus) {
      els.weDoStatus.textContent = "Reading the word…";
      els.weDoStatus.classList.add("status--active");
    }
    await speech.delay(200);
    await speech.speak(currentWord.word, { rate: 0.85 });
    const responseTimeMs = Math.round(performance.now() - weDoScreenStarted);
    track.recordResponse({
      phase: "weDo",
      wordId: currentWord.id,
      correct: true,
      responseTimeMs,
      attempts: 1,
      note: "blend_complete",
    });
    if (els.weDoStatus) {
      els.weDoStatus.textContent = "Nice! Tap “Next word” to continue.";
      els.weDoStatus.classList.remove("status--active");
    }
    setNextButtonsHidden(false);
  }

  async function runIDoSequence() {
    if (iDoRunning || !currentWord) return;
    iDoRunning = true;
    mode = "iDo";
    if (els.iDoStatus) {
      els.iDoStatus.textContent = "Listen and watch…";
      els.iDoStatus.classList.add("status--active");
    }
    setNextButtonsHidden(true);

    await speech.delay(400);
    const b = blendEls();
    for (let i = 0; i < currentWord.phonemes.length; i++) {
      b?.dots().forEach((d, j) => d.classList.toggle("blend-dot--pulse", j === i));
      await speech.speak(currentWord.phonemes[i], { rate: 0.78 });
      await speech.delay(280);
    }
    clearDotHighlights();

    if (els.iDoStatus) els.iDoStatus.textContent = "Watch the blend…";
    await animateIDoDrag();
    await speech.delay(300);
    await speech.speak(currentWord.word, { rate: 0.82 });

    if (els.iDoStatus) {
      els.iDoStatus.textContent = "Tap “Next word” when ready.";
      els.iDoStatus.classList.remove("status--active");
    }
    iDoRunning = false;
    setNextButtonsHidden(false);
  }

  async function animateIDoDrag() {
    const steps = 28;
    for (let s = 0; s <= steps; s++) {
      const p = s / steps;
      updateDragVisual(p);
      highlightDotForProgress(p);
      await speech.delay(16);
    }
    blendSpeaking = true;
    await speech.speakBlendWord(currentWord.word, 0.52);
    blendSpeaking = false;
    clearDotHighlights();
    updateDragVisual(1);
    await speech.delay(400);
    updateDragVisual(0);
  }

  function setupIDoScreen() {
    mode = "iDo";
    const list = getPhaseWords();
    currentWord = list[wordIndex];
    renderWord(currentWord);
    weDoAnswered = false;
    setNextButtonsHidden(true);
    if (els.iDoStatus) els.iDoStatus.textContent = "";
    setPhaseBanner("I Do — Watch and listen");
    showScreen("iDo");
    runIDoSequence();
  }

  function setupWeDoScreen() {
    mode = "weDo";
    weDoScreenStarted = performance.now();
    const list = getPhaseWords();
    currentWord = list[wordIndex];
    renderWord(currentWord);
    weDoAnswered = false;
    setNextButtonsHidden(true);
    if (els.weDoStatus) els.weDoStatus.textContent = "";
    setPhaseBanner("We Do — Your turn");
    showScreen("weDo");
    bindWeDoInteractionsOnce();
  }

  function advanceWordInPhase() {
    const list = getPhaseWords();
    wordIndex++;
    if (wordIndex < list.length) {
      if (mode === "iDo") setupIDoScreen();
      else if (mode === "weDo") setupWeDoScreen();
      return;
    }
    wordIndex = 0;
    if (mode === "iDo") {
      session.phasesDone.iDo = true;
      track.save(session);
      setupWeDoScreen();
      return;
    }
    if (mode === "weDo") {
      session.phasesDone.weDo = true;
      track.save(session);
      setupYouDoScreen();
    }
  }

  let youDoWord = null;
  let youDoStarted = 0;
  let youDoLocked = false;
  let weDoScreenStarted = 0;

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function setupYouDoScreen() {
    mode = "youDo";
    setPhaseBanner("You Do — Match the sound");
    const list = getPhaseWords();
    currentWord = list[wordIndex];
    youDoWord = currentWord;
    youDoLocked = false;
    youDoStarted = performance.now();

    if (els.youDoTarget) els.youDoTarget.textContent = youDoWord.word.toUpperCase();
    els.youDoChoices.innerHTML = "";

    const options = shuffle(
      list.map((w) => ({
        id: w.id,
        word: w,
      }))
    );

    options.forEach((opt, idx) => {
      const row = document.createElement("div");
      row.className = "choice-row";

      const play = document.createElement("button");
      play.type = "button";
      play.className = "choice-btn choice-btn--play";
      play.innerHTML = `<span class="choice-btn__icon" aria-hidden="true">▶</span><span>Listen ${idx + 1}</span>`;
      play.addEventListener("click", () => {
        if (youDoLocked) return;
        speech.cancel();
        speech.speak(opt.word.word, { rate: 0.85 });
      });

      const pick = document.createElement("button");
      pick.type = "button";
      pick.className = "choice-btn choice-btn--pick";
      pick.textContent = "This matches";
      pick.addEventListener("click", () => submitYouDo(opt.word));

      row.appendChild(play);
      row.appendChild(pick);
      els.youDoChoices.appendChild(row);
    });

    showScreen("youDo");
  }

  function submitYouDo(chosen) {
    if (youDoLocked) return;
    youDoLocked = true;
    const rt = Math.round(performance.now() - youDoStarted);
    const correct = chosen.id === youDoWord.id;
    track.recordResponse({
      phase: "youDo",
      wordId: youDoWord.id,
      chosenId: chosen.id,
      correct,
      responseTimeMs: rt,
      attempts: 1,
    });

    if (els.youDoTarget) {
      els.youDoTarget.innerHTML = `<span class="you-target__word">${youDoWord.word}</span> <span class="you-target__mark ${correct ? "is-correct" : "is-wrong"}">${correct ? "✓" : "✗"}</span>`;
    }

    const list = getPhaseWords();
    wordIndex++;
    setTimeout(() => {
      if (wordIndex < list.length) {
        setupYouDoScreen();
      } else {
        session.phasesDone.youDo = true;
        track.markComplete();
        showSummary();
      }
    }, 900);
  }

  function showSummary() {
    showScreen("summary");
    const s = window.__session;
    const total = s.responses.length;
    const youDoRows = s.responses.filter((r) => r.phase === "youDo");
    const youDoCorrect = youDoRows.filter((r) => r.correct).length;

    let html = `<p class="summary-lead">Session <code>${s.id}</code></p>`;
    html += `<p>${total} events recorded. You Do accuracy: <strong>${youDoCorrect} / ${youDoRows.length}</strong> correct.</p>`;
    html += `<h3>You Do</h3><ul class="summary-list">`;
    youDoRows.forEach((r) => {
      html += `<li><strong>${r.wordId}</strong>: ${r.correct ? "correct" : "incorrect"} — ${r.responseTimeMs} ms, 1 attempt</li>`;
    });
    html += `</ul><p class="summary-note">Demo storage: <code>localStorage</code> key <code>phonics_blending_demo_session</code>.</p>`;
    if (els.summaryBody) els.summaryBody.innerHTML = html;
  }

  document.getElementById("btn-start")?.addEventListener("click", () => {
    session = track.createSession();
    window.__session = session;
    wordIndex = 0;
    setupIDoScreen();
  });

  document.querySelectorAll(".btn-next-word").forEach((btn) => {
    btn.addEventListener("click", () => advanceWordInPhase());
  });

  document.getElementById("btn-export")?.addEventListener("click", () => {
    const blob = new Blob([track.exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "phonics-demo-session.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById("btn-new-session")?.addEventListener("click", () => {
    track.clearDemo();
    session = window.__session;
    wordIndex = 0;
    showScreen("intro");
  });

  showScreen("intro");
})();
