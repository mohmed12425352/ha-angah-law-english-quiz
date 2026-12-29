(() => {
  const STORAGE_KEY = "ha_angah_quiz_state_v1";
  const THEME_KEY = "ha_angah_theme_v1";

  const PRAISE_MESSAGES = [
    "شطورة حبيبة بابا! 💖 فخور بيكي جداً، كملي يا بطلة!",
    "شطورة حبيبة بابا! 🌟 إجابة ممتازة، ربنا يوفقك وتجيبي أعلى الدرجات!",
    "برافو عليكي يا شطورة يا حبيبة بابا! 🎉 ما شاء الله عليكي!",
    "أحلى شطورة حبيبة بابا! 👏✨ استمري، خطوة بخطوة نحو الامتياز!",
    "يا سلام عليكي يا شطورة يا حبيبة بابا! 💪❤️ كل سؤال بتحليه بيقربك من التفوق!",
    "تسلم إيدك يا شطورة يا حبيبة بابا! 🌸 ممتازة بجد!",
    "عاش يا بطلة! شطورة حبيبة بابا! 🏆 ربنا يحميكي ويزيدك علم!",
    "الله عليكي يا شطورة يا حبيبة بابا! ⭐👏 كده الامتحان في جيبك!"
  ];

  function getPraiseMessage(qid) {
    const idx = hashCode(qid) % PRAISE_MESSAGES.length;
    return PRAISE_MESSAGES[idx];
  }

  let toastTimer = null;
  function showPraiseToast(msg) {
    let toast = document.getElementById("praiseToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "praiseToast";
      toast.className = "praise-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2800);
  }

  const allPages = (window.QUIZ_PAGES || []).map((p) => ({
    ...p,
    booklet: p.booklet || "ha_angah"
  }));

  let currentBooklet = "ha_angah";
  function getBookletPages() {
    return allPages
      .filter((p) => p.booklet === currentBooklet)
      .sort((a, b) => a.pageNumber - b.pageNumber);
  }

  // Global vocab pool for distractors
  const allVocab = [];
  allPages.forEach((p) => {
    if (p.type === "vocab" && Array.isArray(p.items)) {
      p.items.forEach((it) => allVocab.push(it));
    }
    if (Array.isArray(p.extraVocab)) {
      p.extraVocab.forEach((it) => allVocab.push(it));
    }
  });

  // Deterministic PRNG so option order stays stable per question ID
  function hashCode(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededShuffle(arr, seedStr) {
    const copy = arr.slice();
    let s = hashCode(seedStr) || 1;
    for (let i = copy.length - 1; i > 0; i--) {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      const j = s % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function shuffleOptionsWithAnswer(options, answerIndex, seedStr) {
    const tagged = options.map((text, idx) => ({ text, isCorrect: idx === answerIndex }));
    const shuffled = seededShuffle(tagged, seedStr);
    return {
      options: shuffled.map((x) => x.text),
      answerIndex: shuffled.findIndex((x) => x.isCorrect)
    };
  }

  function buildPageQuestions(page) {
    if (page._cachedQuestions) return page._cachedQuestions;
    const qs = [];
    const prefix = page.booklet === "daheeh" ? `d_p${page.pageNumber}` : `p${page.pageNumber}`;

    function pushVocabQuestions(vocabItems, tag) {
      const pool = vocabItems.length >= 8 ? vocabItems : allVocab;
      vocabItems.forEach((item, idx) => {
        const qIdAr = `${prefix}_${tag}${idx}_ar`;
        const qIdEn = `${prefix}_${tag}${idx}_en`;

        const arDistractors = [];
        const arCandidates = seededShuffle(
          pool.filter((x) => x.ar !== item.ar),
          qIdAr + "_d"
        );
        for (const c of arCandidates) {
          if (!arDistractors.includes(c.ar)) arDistractors.push(c.ar);
          if (arDistractors.length === 3) break;
        }
        const arRes = shuffleOptionsWithAnswer([item.ar, ...arDistractors], 0, qIdAr);
        qs.push({
          id: qIdAr,
          lang: "ar",
          prompt: `ما معنى المصطلح الإنجليزي: «${item.en}»؟`,
          options: arRes.options,
          answerIndex: arRes.answerIndex,
          refText: `${item.en} = ${item.ar}`
        });

        const enDistractors = [];
        const enCandidates = seededShuffle(
          pool.filter((x) => x.en !== item.en),
          qIdEn + "_d"
        );
        for (const c of enCandidates) {
          if (!enDistractors.includes(c.en)) enDistractors.push(c.en);
          if (enDistractors.length === 3) break;
        }
        const enRes = shuffleOptionsWithAnswer([item.en, ...enDistractors], 0, qIdEn);
        qs.push({
          id: qIdEn,
          lang: "en",
          prompt: `What is the English term for: «${item.ar}»?`,
          options: enRes.options,
          answerIndex: enRes.answerIndex,
          refText: `${item.en} = ${item.ar}`
        });
      });
    }

    if (page.type === "info") {
      (page.questions || []).forEach((q) => {
        const res = shuffleOptionsWithAnswer(q.options, q.answerIndex, q.id);
        qs.push({ ...q, options: res.options, answerIndex: res.answerIndex });
      });
    } else if (page.type === "vocab") {
      pushVocabQuestions(page.items, "v");
    } else if (page.type === "mcq_list") {
      if (Array.isArray(page.extraVocab) && page.extraVocab.length) {
        pushVocabQuestions(page.extraVocab, "ev");
      }

      page.items.forEach((item) => {
        qs.push({
          id: `${prefix}_q${item.num}_en`,
          lang: "en",
          prompt: `(${item.num}) ${item.en}`,
          options: item.optionsEn,
          answerIndex: item.answerIndex,
          refText: item.ar
        });
        qs.push({
          id: `${prefix}_q${item.num}_ar`,
          lang: "ar",
          prompt: `(${item.num}) ${item.ar}`,
          options: item.optionsAr,
          answerIndex: item.answerIndex,
          refText: item.en
        });
      });

      (page.extraTexts || []).forEach((ex, idx) => {
        const idAr = `${prefix}_ex${idx}_ar`;
        const idEn = `${prefix}_ex${idx}_en`;
        const resAr = shuffleOptionsWithAnswer(ex.qAr.options, ex.qAr.answerIndex, idAr);
        const resEn = shuffleOptionsWithAnswer(ex.qEn.options, ex.qEn.answerIndex, idEn);
        qs.push({
          id: idAr,
          lang: "ar",
          prompt: ex.qAr.prompt,
          options: resAr.options,
          answerIndex: resAr.answerIndex
        });
        qs.push({
          id: idEn,
          lang: "en",
          prompt: ex.qEn.prompt,
          options: resEn.options,
          answerIndex: resEn.answerIndex
        });
      });
    } else if (page.type === "text_points") {
      page.items.forEach((item, idx) => {
        const idAr = `${prefix}_t${idx}_ar`;
        const idEn = `${prefix}_t${idx}_en`;
        const resAr = shuffleOptionsWithAnswer(item.qAr.options, item.qAr.answerIndex, idAr);
        const resEn = shuffleOptionsWithAnswer(item.qEn.options, item.qEn.answerIndex, idEn);
        qs.push({
          id: idAr,
          lang: "ar",
          prompt: item.qAr.prompt,
          options: resAr.options,
          answerIndex: resAr.answerIndex
        });
        qs.push({
          id: idEn,
          lang: "en",
          prompt: item.qEn.prompt,
          options: resEn.options,
          answerIndex: resEn.answerIndex
        });
      });
    }

    page._cachedQuestions = qs;
    return qs;
  }

  // State
  let answersState = {};
  try {
    answersState = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    answersState = {};
  }

  let currentPageNumber = 1;
  let currentTab = "study"; // "study" | "quiz"
  let quizLangFilter = "all"; // "all" | "ar" | "en"
  let examMode = false;
  let examQuestions = [];
  let examAnswers = {};
  let searchQuery = "";

  // Elements
  const sidebar = document.getElementById("sidebar");
  const menuToggle = document.getElementById("menuToggle");
  const pageNav = document.getElementById("pageNav");
  const contentArea = document.getElementById("contentArea");
  const pageSearchInput = document.getElementById("pageSearchInput");
  const examModeBtn = document.getElementById("examModeBtn");
  const resetProgressBtn = document.getElementById("resetProgressBtn");
  const themeToggle = document.getElementById("themeToggle");
  const themeToggleMobile = document.getElementById("themeToggleMobile");

  // Theme setup
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const icon = theme === "dark" ? "☀️" : "🌙";
    themeToggle.textContent = icon;
    themeToggleMobile.textContent = icon;
    localStorage.setItem(THEME_KEY, theme);
  }
  applyTheme(localStorage.getItem(THEME_KEY) || "light");

  const toggleTheme = () => {
    const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(cur);
  };
  themeToggle.addEventListener("click", toggleTheme);
  themeToggleMobile.addEventListener("click", toggleTheme);

  menuToggle.addEventListener("click", () => {
    sidebar.classList.toggle("open");
  });

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(answersState));
  }

  function speakEnglish(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  }

  function updateOverallProgress() {
    let totalQ = 0;
    let answeredQ = 0;
    let correctQ = 0;

    getBookletPages().forEach((p) => {
      const qs = buildPageQuestions(p);
      totalQ += qs.length;
      qs.forEach((q) => {
        if (answersState[q.id] !== undefined) {
          answeredQ++;
          if (answersState[q.id] === q.answerIndex) correctQ++;
        }
      });
    });

    const pct = totalQ ? Math.round((answeredQ / totalQ) * 100) : 0;
    const acc = answeredQ ? Math.round((correctQ / answeredQ) * 100) : 0;
    document.getElementById("overallProgressText").textContent = `${answeredQ} / ${totalQ}`;
    document.getElementById("overallProgressFill").style.width = `${pct}%`;
    document.getElementById("overallCorrect").textContent = `✅ ${correctQ} صحيح`;
    document.getElementById("overallAccuracy").textContent = `🎯 ${acc}%`;
  }

  function renderSidebar() {
    const q = searchQuery.trim().toLowerCase();
    pageNav.innerHTML = "";

    getBookletPages().forEach((p) => {
      if (q) {
        const matchTitle = p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q);
        const matchItems = [...(p.items || []), ...(p.extraVocab || [])].some(
          (it) =>
            (it.en && it.en.toLowerCase().includes(q)) ||
            (it.ar && it.ar.toLowerCase().includes(q))
        );
        if (!matchTitle && !matchItems) return;
      }

      const qs = buildPageQuestions(p);
      let done = 0;
      qs.forEach((item) => {
        if (answersState[item.id] !== undefined) done++;
      });

      const btn = document.createElement("button");
      btn.className = `nav-item ${!examMode && p.pageNumber === currentPageNumber ? "active" : ""}`;
      btn.innerHTML = `
        <span class="nav-item-title">${p.title}</span>
        <span class="nav-item-badge">${done}/${qs.length}</span>
      `;
      btn.addEventListener("click", () => {
        examMode = false;
        currentPageNumber = p.pageNumber;
        sidebar.classList.remove("open");
        render();
      });
      pageNav.appendChild(btn);
    });
  }

  function renderStudyContent(page) {
    if (page.type === "info" || page.type === "text_points") {
      return `
        <div class="study-list">
          ${page.items
            .map(
              (item, idx) => `
            <div class="study-item">
              <div class="study-item-header">
                <span class="study-num">نقطة ${idx + 1}</span>
                <button class="speak-btn" data-speak="${escapeAttr(item.en)}">🔊 نطق</button>
              </div>
              <div class="study-en">${escapeHtml(item.en)}</div>
              <div class="study-ar">${escapeHtml(item.ar)}</div>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    }

    if (page.type === "vocab") {
      return `
        <div class="vocab-grid">
          ${page.items
            .map(
              (item, idx) => `
            <div class="vocab-card">
              <div class="vocab-top">
                <span class="study-num">#${idx + 1}</span>
                <button class="speak-btn" data-speak="${escapeAttr(item.en)}">🔊 استماع</button>
              </div>
              <div class="vocab-en">${escapeHtml(item.en)}</div>
              <div class="vocab-ar">${escapeHtml(item.ar)}</div>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    }

    if (page.type === "mcq_list") {
      const extraVocabHtml = (page.extraVocab && page.extraVocab.length)
        ? `<div class="vocab-grid" style="margin-bottom:16px;">
            ${page.extraVocab
              .map(
                (item, idx) => `
              <div class="vocab-card">
                <div class="vocab-top">
                  <span class="study-num">مصطلح #${idx + 1}</span>
                  <button class="speak-btn" data-speak="${escapeAttr(item.en)}">🔊 استماع</button>
                </div>
                <div class="vocab-en">${escapeHtml(item.en)}</div>
                <div class="vocab-ar">${escapeHtml(item.ar)}</div>
              </div>
            `
              )
              .join("")}
          </div>`
        : "";

      const mcqsHtml = page.items
        .map(
          (item) => `
        <div class="study-item">
          <div class="study-item-header">
            <span class="study-num">سؤال ${item.num}</span>
            <button class="speak-btn" data-speak="${escapeAttr(item.en)}">🔊 نطق</button>
          </div>
          <div class="study-en">${escapeHtml(item.en)}</div>
          <div class="study-ar">${escapeHtml(item.ar)}</div>
          <div class="study-answer-pill">
            الإجابة الصحيحة: ${escapeHtml(item.optionsEn[item.answerIndex])} — (${escapeHtml(item.optionsAr[item.answerIndex])})
          </div>
        </div>
      `
        )
        .join("");

      const extraHtml = (page.extraTexts || [])
        .map(
          (ex, i) => `
        <div class="study-item">
          <div class="study-item-header">
            <span class="study-num">مقدمة المنهج (${i + 1})</span>
            <button class="speak-btn" data-speak="${escapeAttr(ex.en)}">🔊 نطق</button>
          </div>
          <div class="study-en">${escapeHtml(ex.en)}</div>
          <div class="study-ar">${escapeHtml(ex.ar)}</div>
        </div>
      `
        )
        .join("");

      return `${extraVocabHtml}<div class="study-list">${mcqsHtml}${extraHtml}</div>`;
    }

    return "";
  }

  function renderQuizQuestions(questions, stateObj, onAnswer) {
    const filtered =
      quizLangFilter === "all"
        ? questions
        : questions.filter((q) => q.lang === quizLangFilter);

    let answered = 0;
    let correct = 0;
    filtered.forEach((q) => {
      if (stateObj[q.id] !== undefined) {
        answered++;
        if (stateObj[q.id] === q.answerIndex) correct++;
      }
    });

    const summaryBar = `
      <div class="quiz-summary-bar">
        <div>
          <strong>الأسئلة المعروضة:</strong> ${filtered.length} سؤال
          &nbsp;|&nbsp;
          <strong>المجاب عنه:</strong> ${answered} / ${filtered.length}
          &nbsp;|&nbsp;
          <strong>الصحيح:</strong> ${correct}
        </div>
        <button class="btn-secondary" id="clearPageQuizBtn">مسح إجابات هذه الصفحة</button>
      </div>
    `;

    const listHtml = filtered
      .map((q, idx) => {
        const chosen = stateObj[q.id];
        const isAnswered = chosen !== undefined;
        const isEn = q.lang === "en";

        return `
          <div class="question-card" data-qid="${escapeAttr(q.id)}">
            <div class="question-meta">
              <span class="q-badge ${q.lang}">${isEn ? "🇬🇧 English Question" : "🇪🇬 سؤال بالعربي"} • #${idx + 1}</span>
              ${isEn ? `<button class="speak-btn" data-speak="${escapeAttr(q.prompt)}">🔊</button>` : ""}
            </div>
            <div class="question-prompt ${isEn ? "en-text" : ""}">${escapeHtml(q.prompt)}</div>
            <div class="options-grid">
              ${q.options
                .map((opt, optIdx) => {
                  let cls = "option-btn";
                  if (isEn) cls += " en-text";
                  if (isAnswered) {
                    if (optIdx === q.answerIndex) cls += " correct";
                    else if (optIdx === chosen) cls += " wrong";
                  }
                  return `<button class="${cls}" data-qid="${escapeAttr(q.id)}" data-opt="${optIdx}" ${isAnswered ? "disabled" : ""}>${escapeHtml(opt)}</button>`;
                })
                .join("")}
            </div>
            ${
              isAnswered
                ? `<div class="q-feedback ${chosen === q.answerIndex ? "ok" : "err"}">
                    ${
                      chosen === q.answerIndex
                        ? `🎉 ${escapeHtml(getPraiseMessage(q.id))}`
                        : `💪 ولا يهمك يا حبيبة بابا، ركزي في الإجابة الصحيحة: ${escapeHtml(q.options[q.answerIndex])}`
                    }
                    ${q.refText ? `<div style="margin-top:4px;opacity:0.85;font-weight:500;">${escapeHtml(q.refText)}</div>` : ""}
                  </div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    return summaryBar + `<div class="quiz-list">${listHtml}</div>`;
  }

  function renderPageView() {
    const pages = getBookletPages();
    const pageIdx = Math.max(0, pages.findIndex((p) => p.pageNumber === currentPageNumber));
    const page = pages[pageIdx] || pages[0];
    const qs = buildPageQuestions(page);
    const totalStudyCount = (page.items || []).length + (page.extraVocab || []).length;

    contentArea.innerHTML = `
      <div class="page-header-card">
        <div class="page-header-top">
          <div>
            <span class="page-tag">صفحة ${page.pageNumber} من ${pages.length}</span>
            <h2>${escapeHtml(page.title)}</h2>
            <p class="page-subtitle">${escapeHtml(page.subtitle)}</p>
          </div>
          <div class="page-nav-btns">
            <button class="btn-secondary" id="prevPageBtn" ${pageIdx <= 0 ? "disabled" : ""}>◀ الصفحة السابقة</button>
            <button class="btn-secondary" id="nextPageBtn" ${pageIdx >= pages.length - 1 ? "disabled" : ""}>الصفحة التالية ▶</button>
          </div>
        </div>
      </div>

      <div class="tabs-bar">
        <div class="tab-group">
          <button class="tab-btn ${currentTab === "study" ? "active" : ""}" id="tabStudy">
            📖 محتوى الصفحة بالكامل (${totalStudyCount})
          </button>
          <button class="tab-btn ${currentTab === "quiz" ? "active" : ""}" id="tabQuiz">
            ✍️ كويز الصفحة عربي + إنجليزي (${qs.length} سؤال)
          </button>
        </div>

        ${
          currentTab === "quiz"
            ? `<div class="filter-group">
                <button class="filter-pill ${quizLangFilter === "all" ? "active" : ""}" data-filter="all">الكل (${qs.length})</button>
                <button class="filter-pill ${quizLangFilter === "ar" ? "active" : ""}" data-filter="ar">عربي (${qs.filter((x) => x.lang === "ar").length})</button>
                <button class="filter-pill ${quizLangFilter === "en" ? "active" : ""}" data-filter="en">English (${qs.filter((x) => x.lang === "en").length})</button>
              </div>`
            : ""
        }
      </div>

      ${currentTab === "study" ? renderStudyContent(page) : renderQuizQuestions(qs, answersState)}
    `;

    // Wire events
    document.getElementById("prevPageBtn").addEventListener("click", () => {
      if (pageIdx > 0) {
        currentPageNumber = pages[pageIdx - 1].pageNumber;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    document.getElementById("nextPageBtn").addEventListener("click", () => {
      if (pageIdx < pages.length - 1) {
        currentPageNumber = pages[pageIdx + 1].pageNumber;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    document.getElementById("tabStudy").addEventListener("click", () => {
      currentTab = "study";
      renderPageView();
    });

    document.getElementById("tabQuiz").addEventListener("click", () => {
      currentTab = "quiz";
      renderPageView();
    });

    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        quizLangFilter = btn.getAttribute("data-filter");
        renderPageView();
      });
    });

    document.querySelectorAll("[data-speak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        speakEnglish(btn.getAttribute("data-speak"));
      });
    });

    const clearBtn = document.getElementById("clearPageQuizBtn");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        qs.forEach((q) => delete answersState[q.id]);
        saveState();
        render();
      });
    }

    document.querySelectorAll(".option-btn[data-qid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.getAttribute("data-qid");
        const opt = Number(btn.getAttribute("data-opt"));
        const qObj = qs.find((x) => x.id === qid);
        answersState[qid] = opt;
        saveState();
        updateOverallProgress();
        renderSidebar();
        renderPageView();
        if (qObj && opt === qObj.answerIndex) {
          showPraiseToast(getPraiseMessage(qid));
        }
      });
    });
  }

  function startExamMode() {
    const allQs = [];
    allPages.forEach((p) => {
      if (p.type !== "info") {
        buildPageQuestions(p).forEach((q) => allQs.push(q));
      }
    });
    // Shuffle randomly and pick 40 questions (20 AR + 20 EN)
    const arPool = allQs.filter((q) => q.lang === "ar").sort(() => Math.random() - 0.5).slice(0, 20);
    const enPool = allQs.filter((q) => q.lang === "en").sort(() => Math.random() - 0.5).slice(0, 20);
    examQuestions = [...arPool, ...enPool].sort(() => Math.random() - 0.5);
    examAnswers = {};
    examMode = true;
    sidebar.classList.remove("open");
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderExamView() {
    contentArea.innerHTML = `
      <div class="page-header-card">
        <div class="page-header-top">
          <div>
            <span class="page-tag">محاكاة الامتحان النهائي</span>
            <h2>اختبار شامل (40 سؤال MCQ: 20 عربي + 20 إنجليزي)</h2>
            <p class="page-subtitle">محاكاة لنظام الامتحان المذكور في صفحة 4 (مصطلحات + جمل)</p>
          </div>
          <div class="page-nav-btns">
            <button class="btn-secondary" id="newExamBtn">🎲 أسئلة جديدة</button>
            <button class="btn-secondary" id="exitExamBtn">↩ العودة للصفحات</button>
          </div>
        </div>
      </div>

      <div class="tabs-bar">
        <div class="filter-group">
          <button class="filter-pill ${quizLangFilter === "all" ? "active" : ""}" data-filter="all">الكل (${examQuestions.length})</button>
          <button class="filter-pill ${quizLangFilter === "ar" ? "active" : ""}" data-filter="ar">عربي (20)</button>
          <button class="filter-pill ${quizLangFilter === "en" ? "active" : ""}" data-filter="en">English (20)</button>
        </div>
      </div>

      ${renderQuizQuestions(examQuestions, examAnswers)}
    `;

    document.getElementById("newExamBtn").addEventListener("click", startExamMode);
    document.getElementById("exitExamBtn").addEventListener("click", () => {
      examMode = false;
      render();
    });

    const clearBtn = document.getElementById("clearPageQuizBtn");
    if (clearBtn) {
      clearBtn.textContent = "إعادة بدء هذا الاختبار";
      clearBtn.addEventListener("click", () => {
        examAnswers = {};
        renderExamView();
      });
    }

    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        quizLangFilter = btn.getAttribute("data-filter");
        renderExamView();
      });
    });

    document.querySelectorAll("[data-speak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        speakEnglish(btn.getAttribute("data-speak"));
      });
    });

    document.querySelectorAll(".option-btn[data-qid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.getAttribute("data-qid");
        const opt = Number(btn.getAttribute("data-opt"));
        const qObj = examQuestions.find((x) => x.id === qid);
        examAnswers[qid] = opt;
        renderExamView();
        if (qObj && opt === qObj.answerIndex) {
          showPraiseToast(getPraiseMessage(qid));
        }
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  function render() {
    updateOverallProgress();
    renderSidebar();
    if (examMode) renderExamView();
    else renderPageView();
  }

  pageSearchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderSidebar();
  });

  document.querySelectorAll(".booklet-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentBooklet = btn.getAttribute("data-booklet");
      document.querySelectorAll(".booklet-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      examMode = false;
      currentPageNumber = 1;
      render();
    });
  });

  examModeBtn.addEventListener("click", startExamMode);

  resetProgressBtn.addEventListener("click", () => {
    if (confirm("هل أنت متأكد من مسح جميع إجاباتك المحفوظة؟")) {
      answersState = {};
      saveState();
      render();
    }
  });

  render();
})();
