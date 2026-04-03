/**
 * Web Speech API helpers — timing aligned with UI via promises + cancel.
 */
(function () {
  let currentUtterance = null;

  function speak(text, opts = {}) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = opts.rate ?? 0.9;
      u.pitch = opts.pitch ?? 1;
      u.volume = opts.volume ?? 1;
      u.onend = () => {
        currentUtterance = null;
        resolve();
      };
      u.onerror = () => {
        currentUtterance = null;
        resolve();
      };
      currentUtterance = u;
      window.speechSynthesis.speak(u);
    });
  }

  function cancel() {
    window.speechSynthesis.cancel();
    currentUtterance = null;
  }

  function speakChain(items, gapMs = 0) {
    return items.reduce(
      (p, item) =>
        p.then(() =>
          typeof item === "string"
            ? speak(item)
            : speak(item.text, item.opts || {})
        ).then(() => (gapMs ? delay(gapMs) : Promise.resolve())),
      Promise.resolve()
    );
  }

  function delay(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  /**
   * Continuous blend: one slow utterance of the whole word during drag.
   */
  function speakBlendWord(word, rate = 0.55) {
    cancel();
    return speak(word, { rate });
  }

  window.PhonicsSpeech = {
    speak,
    cancel,
    speakChain,
    delay,
    speakBlendWord,
  };
})();
