(() => {
  "use strict";

  const questions = window.AIP_QUESTIONS;
  const bank = new Map(questions.map(question => [question.id, question]));
  const examQuestions = 75;
  const examMinutes = 180;
  const millisecondsPerQuestion = examMinutes * 60_000 / examQuestions;
  const modes = {
    quick: "Quick quiz",
    mock: "Exam-length mock",
    full: "Full bank",
    part1: "Part 1",
    part2: "Part 2",
    part3: "Part 3",
    missed: "Missed questions"
  };
  const storageKey = "aip-c01-practice-v1";

  const byId = id => document.getElementById(id);
  const mode = byId("mode");
  const form = byId("answer-form");
  const choices = byId("choices");
  const feedback = byId("feedback");
  const next = byId("next");
  const navigator = byId("question-nav");
  const clock = byId("clock");
  const countdown = byId("countdown");

  function shuffled(ids) {
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  }

  function newSession(set, retryIds = []) {
    const ids = set === "missed" ? retryIds : questions
      .filter(question => !set.startsWith("part") || question.part === Number(set.at(-1)))
      .map(question => question.id);
    return {
      set,
      ids: set === "quick" || set === "mock"
        ? shuffled(ids).slice(0, set === "quick" ? 10 : examQuestions)
        : ids,
      index: 0,
      answers: [],
      draft: [],
      results: false,
      deadline: null,
      finished: null
    };
  }

  function formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const remainder = String(seconds % 60).padStart(2, "0");
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
  }

  function beginTimedSession(attempt) {
    attempt.deadline = Date.now() + attempt.ids.length * millisecondsPerQuestion;
    session = attempt;
    choosing = false;
    byId("timer-warning").textContent = "";
    render("position");
  }

  function validSelection(question, selection, submitted) {
    return Array.isArray(selection) &&
      (submitted ? selection.length === question.answer.length : selection.length <= question.answer.length) &&
      new Set(selection).size === selection.length &&
      selection.every(letter => question.choices.some(choice => choice.letter === letter));
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && saved.deadline === undefined) {
        saved.deadline = null;
        saved.finished = saved.answers?.length === saved.ids?.length ? "complete" : null;
      }
      if (
        saved && Object.hasOwn(modes, saved.set) &&
        Array.isArray(saved.ids) && saved.ids.length > 0 &&
        new Set(saved.ids).size === saved.ids.length && saved.ids.every(id => bank.has(id)) &&
        Array.isArray(saved.answers) && saved.answers.length <= saved.ids.length &&
        Number.isInteger(saved.index) && saved.index >= 0 &&
        saved.index < saved.ids.length && (saved.finished || saved.index <= saved.answers.length) &&
        (saved.deadline === null || (Number.isSafeInteger(saved.deadline) && saved.deadline > 0)) &&
        [null, "complete", "expired"].includes(saved.finished) &&
        (saved.finished !== "complete" || saved.answers.length === saved.ids.length) &&
        (saved.finished !== "expired" || saved.deadline !== null) &&
        typeof saved.results === "boolean" && (!saved.results || saved.finished) &&
        saved.answers.every((answer, i) => validSelection(bank.get(saved.ids[i]), answer, true)) &&
        validSelection(bank.get(saved.ids[saved.answers.length]) ?? bank.get(saved.ids.at(-1)), saved.draft, false)
      ) {
        return saved;
      }
    } catch {
      // Keep the quiz usable when storage is unavailable.
    }
    return newSession("quick");
  }

  let session = restore();
  let choosing = session.deadline === null && !session.finished;

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(session));
    } catch {
      // Keep the current in-memory session if the browser denies storage.
    }
  }

  function matchesKey(question, selection = []) {
    return question.answer.length === selection.length && question.answer.every(letter => selection.includes(letter));
  }

  function missedQuestions() {
    return session.ids.filter((id, i) => !matchesKey(bank.get(id), session.answers[i]));
  }

  function expireIfNeeded() {
    if (session.deadline === null || session.finished || Date.now() < session.deadline) return false;
    const unanswered = bank.get(session.ids[session.answers.length]);
    if (unanswered && validSelection(unanswered, session.draft, true)) {
      session.answers.push(session.draft);
    }
    session.draft = [];
    session.finished = "expired";
    session.results = true;
    choosing = false;
    render();
    return true;
  }

  function updateClock() {
    const running = session.deadline !== null && !session.finished;
    clock.hidden = !running;
    if (!running) {
      byId("timer-warning").textContent = "";
      return;
    }
    const secondsLeft = Math.ceil((session.deadline - Date.now()) / 1000);
    const display = formatTime(Math.max(0, secondsLeft));
    if (countdown.textContent !== display) countdown.textContent = display;
    clock.classList.toggle("urgent", secondsLeft <= 60);
    const warning = secondsLeft <= 60 ? "One minute or less remaining." : "";
    if (byId("timer-warning").textContent !== warning) byId("timer-warning").textContent = warning;
  }

  function tick() {
    if (!expireIfNeeded()) updateClock();
  }

  function setQuestionText(stem) {
    const sections = stem.replace(/([.!?]) (What solution will meet these requirements\?)$/, "$1\n\n$2").split(/\n\n+/);
    const last = sections.at(-1);
    const hasPrompt = sections.length > 1 && /\?$|\(Choose (?:two|three)\.?\)$/i.test(last);
    const context = byId("question-context");
    context.replaceChildren();
    byId("question-title").textContent = hasPrompt ? sections.pop() : "Question " + session.ids[session.index];
    for (const section of sections) {
      const code = section.match(/^```\w*\n([\s\S]+)\n```$/);
      if (code) {
        const pre = document.createElement("pre");
        const content = document.createElement("code");
        content.textContent = code[1];
        pre.append(content);
        context.append(pre);
      } else {
        const paragraph = document.createElement("p");
        paragraph.textContent = section;
        context.append(paragraph);
      }
    }
  }

  function updateSelection(question, selection, reviewed) {
    for (const label of choices.children) {
      const input = label.querySelector("input");
      const selected = selection.includes(input.value);
      label.classList.toggle("selected", selected);
      input.checked = selected;
      input.disabled = reviewed || (!selected && input.type === "checkbox" && selection.length >= question.answer.length);
    }
    next.disabled = !reviewed && selection.length !== question.answer.length;
    byId("selection-status").textContent = reviewed ? "" : `${selection.length} of ${question.answer.length} selected`;
  }

  function renderChoices(question, selection, reviewed) {
    choices.replaceChildren();
    for (const option of question.choices) {
      const label = document.createElement("label");
      label.className = "choice";
      const input = document.createElement("input");
      input.name = "answer";
      input.type = question.answer.length === 1 ? "radio" : "checkbox";
      input.value = option.letter;
      const copy = document.createElement("span");
      copy.className = "choice-text";
      const letter = document.createElement("span");
      letter.className = "choice-letter";
      letter.textContent = option.letter + ".";
      copy.append(letter, " " + option.text);
      if (reviewed) {
        label.classList.add("locked");
        const correct = question.answer.includes(option.letter);
        const selected = selection.includes(option.letter);
        if (correct || selected) {
          label.classList.add(correct ? "correct" : "incorrect");
          const badge = document.createElement("span");
          badge.className = "choice-state";
          badge.textContent = correct
            ? (selected ? "Correct · Your selection" : "Correct answer")
            : "Your selection";
          copy.append(badge);
        }
      }
      label.append(input, copy);
      choices.append(label);
    }
    updateSelection(question, selection, reviewed);
  }

  function renderNavigator() {
    const total = session.ids.length;
    const reviewed = session.answers.length;
    byId("progress").max = total;
    byId("progress").value = reviewed;
    byId("progress-text").textContent = `${reviewed} of ${total} submitted`;
    navigator.replaceChildren();
    for (let index = 0; index < total; index += 1) {
      const button = document.createElement("button");
      const status = index < reviewed ? "submitted" : session.finished ? "unanswered" : index === reviewed ? "available" : "upcoming";
      button.type = "button";
      button.textContent = index + 1;
      button.dataset.index = index;
      button.setAttribute("aria-label", `Question ${index + 1}, ${status}`);
      button.disabled = !session.finished && index > reviewed;
      button.classList.toggle("reviewed", index < reviewed);
      if (index === session.index && !session.results) button.setAttribute("aria-current", "step");
      navigator.append(button);
    }
    const current = navigator.querySelector('[aria-current="step"]');
    if (current) {
      const bounds = navigator.getBoundingClientRect();
      const buttonBounds = current.getBoundingClientRect();
      if (buttonBounds.bottom > bounds.bottom) navigator.scrollTop += buttonBounds.bottom - bounds.bottom + 4;
      if (buttonBounds.top < bounds.top) navigator.scrollTop -= bounds.top - buttonBounds.top + 4;
    }
  }

  function renderQuestion(focusTarget) {
    const question = bank.get(session.ids[session.index]);
    const submitted = session.answers[session.index];
    const reviewed = Boolean(submitted || session.finished);
    const selection = reviewed ? submitted ?? [] : session.draft;
    const correct = reviewed && matchesKey(question, selection);
    byId("position").textContent = `Question ${session.index + 1} of ${session.ids.length}`;
    byId("source-number").textContent = `Bank question #${question.id}`;
    byId("instructions").textContent = question.answer.length === 1 ? "Select one answer" : `Select ${question.answer.length} answers`;
    setQuestionText(question.stem);
    renderChoices(question, selection, reviewed);

    feedback.hidden = !reviewed;
    feedback.classList.toggle("good", correct);
    feedback.classList.toggle("bad", Boolean(submitted && !correct));
    byId("feedback-title").textContent = reviewed ? (submitted ? (correct ? "Correct" : "Incorrect") : "Unanswered") : "";
    byId("answer-key").textContent = reviewed ? `Answer key · ${question.answer.join(", ")}` : "";
    byId("explanation").textContent = reviewed ? question.explanation : "";
    byId("back").disabled = session.index === 0;
    next.textContent = reviewed ? (session.index === session.ids.length - 1 ? "View results" : "Continue") : "Next";

    if (focusTarget) byId(focusTarget).focus();
  }

  function renderResults() {
    const total = session.ids.length;
    const count = total - missedQuestions().length;
    const unanswered = total - session.answers.length;
    byId("results-set").textContent = modes[session.set];
    byId("results-title").textContent = session.finished === "expired" ? "Time’s up" : "Practice complete";
    byId("score").textContent = `${Math.round(count * 100 / total)}%`;
    byId("score-detail").textContent = `${count} of ${total} questions correct` +
      (unanswered ? ` · ${unanswered} unanswered` : "");
    byId("retry").hidden = count === total;
    byId("results-title").focus();
  }

  function updateSessionLimit() {
    const counts = {quick: 10, mock: examQuestions, full: questions.length};
    const count = counts[mode.value] ?? questions.filter(question => question.part === Number(mode.value.at(-1))).length;
    const seconds = count * millisecondsPerQuestion / 1000;
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    byId("session-limit").textContent = `Time limit · ${minutes} min` + (remainder ? ` ${remainder} sec` : "");
    const resuming = session.deadline === null && mode.value === session.set && (session.answers.length || session.draft.length);
    byId("start-button").textContent = resuming ? "Resume with timer" : "Start session";
  }

  function render(focusTarget) {
    if (expireIfNeeded()) return;
    byId("start-view").hidden = !choosing;
    byId("quiz-view").hidden = choosing || session.results;
    byId("results").hidden = choosing || !session.results;
    byId("session-tools").hidden = choosing;
    byId("session-progress").hidden = choosing;
    byId("navigator-panel").hidden = choosing;
    byId("cancel-start").hidden = session.deadline === null && !session.finished;
    byId("back-to-results").hidden = !session.finished || session.results;
    updateClock();
    if (choosing) {
      updateSessionLimit();
      if (focusTarget) byId("start-title").focus();
      save();
      return;
    }
    renderNavigator();
    if (session.results) renderResults();
    else renderQuestion(focusTarget);
    save();
  }

  function goTo(index) {
    if (expireIfNeeded()) return;
    session.index = index;
    session.results = false;
    render("position");
  }

  form.addEventListener("change", event => {
    if (expireIfNeeded() || session.finished || !event.target.matches('input[name="answer"]') || session.index < session.answers.length) return;
    const question = bank.get(session.ids[session.index]);
    session.draft = [...choices.querySelectorAll("input:checked")].map(input => input.value);
    updateSelection(question, session.draft, false);
    save();
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (expireIfNeeded()) return;
    const question = bank.get(session.ids[session.index]);
    if (session.finished || session.index < session.answers.length) {
      if (session.index === session.ids.length - 1) {
        session.results = true;
        render();
      } else {
        goTo(session.index + 1);
      }
    } else if (validSelection(question, session.draft, true)) {
      session.answers.push(session.draft);
      session.draft = [];
      if (session.answers.length === session.ids.length) session.finished = "complete";
      render("feedback-title");
    }
  });

  byId("back").addEventListener("click", () => goTo(session.index - 1));
  navigator.addEventListener("click", event => {
    const button = event.target.closest("button[data-index]");
    if (button && !button.disabled) goTo(Number(button.dataset.index));
  });
  byId("review").addEventListener("click", () => goTo(0));
  byId("back-to-results").addEventListener("click", () => {
    session.results = true;
    render();
  });
  byId("retry").addEventListener("click", () => {
    beginTimedSession(newSession("missed", missedQuestions()));
  });
  byId("new-session").addEventListener("click", () => {
    if (expireIfNeeded()) return;
    choosing = true;
    render("start-title");
  });
  byId("cancel-start").addEventListener("click", () => {
    if (expireIfNeeded()) return;
    choosing = false;
    render("position");
  });
  mode.addEventListener("change", updateSessionLimit);
  byId("session-form").addEventListener("submit", event => {
    event.preventDefault();
    if (expireIfNeeded()) return;
    if (session.deadline === null && !session.finished && session.set === mode.value) {
      beginTimedSession(session);
      return;
    }
    const unfinished = !session.finished && (session.answers.length || session.draft.length);
    if (unfinished && !window.confirm("Replace this practice session? Its progress will be cleared.")) return;
    beginTimedSession(newSession(mode.value));
  });

  if (session.set !== "missed") mode.value = session.set;
  render();
  window.setInterval(tick, 250);
  document.addEventListener("visibilitychange", tick);
})();
