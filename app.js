(function () {
  'use strict';

  var DATA = window.APP_DATA;
  var KEY = 'engpath_v1';
  var XP_PER_CORRECT = 10;
  var XP_LESSON_BONUS = 20;
  var LEVEL_STEP = 250;

  /* ======================= state ======================= */
  var state = (function () {
    var s = {
      v: 1,
      xp: 0,
      streak: 0,
      lastDay: null,
      done: {},
      sound: true
    };
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (typeof p.xp === 'number' && isFinite(p.xp)) s.xp = Math.max(0, p.xp);
          if (typeof p.streak === 'number' && isFinite(p.streak)) s.streak = Math.max(0, p.streak);
          if (typeof p.lastDay === 'string') s.lastDay = p.lastDay;
          if (p.done && typeof p.done === 'object') s.done = p.done;
          if (typeof p.sound === 'boolean') s.sound = p.sound;
        }
      }
    } catch (e) {}
    return s;
  })();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function dayKey(d) {
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function touchDay() {
    var today = dayKey(new Date());
    if (state.lastDay === today) return;
    var y = new Date();
    y.setDate(y.getDate() - 1);
    if (state.lastDay && dayKey(y) === state.lastDay) state.streak = state.streak + 1;
    else state.streak = 1;
    state.lastDay = today;
    save();
  }

  /* ======================= content index ======================= */
  var ALL = [];
  DATA.units.forEach(function (u) {
    u.lessons.forEach(function (l) {
      ALL.push({ unit: u, lesson: l });
    });
  });

  function lessonPos(id) {
    for (var i = 0; i < ALL.length; i++) if (ALL[i].lesson.id === id) return i;
    return -1;
  }

  function isUnlocked(id) {
    var i = lessonPos(id);
    return i === 0 || !!state.done[ALL[i - 1].lesson.id];
  }

  function doneCount() {
    var n = 0;
    for (var k in state.done) if (state.done[k]) n++;
    return n;
  }

  function unitItems(unit) {
    var p = [];
    unit.lessons.forEach(function (l) {
      p = p.concat(l.items);
    });
    return p;
  }

  function allItems() {
    var p = [];
    ALL.forEach(function (a) {
      p = p.concat(a.lesson.items);
    });
    return p;
  }

  function allSentences() {
    var p = [];
    ALL.forEach(function (a) {
      if (a.lesson.sentences) p = p.concat(a.lesson.sentences);
    });
    return p;
  }

  /* ======================= helpers ======================= */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function ltr(t) {
    return '<span dir="ltr" style="unicode-bidi:isolate">' + t + '</span>';
  }

  function mmss(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  var toastTimer = null;
  function toast(msg) {
    var old = document.querySelector('.toast');
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2200);
  }

  /* ======================= sound (no music, short blips only) ======================= */
  var actx = null;
  function ac() {
    if (!actx) {
      try {
        var C = window.AudioContext || window.webkitAudioContext;
        if (C) actx = new C();
      } catch (e) {
        actx = null;
      }
    }
    return actx;
  }

  function beep(freq, start, dur, type, vol) {
    if (!state.sound) return;
    var c = ac();
    if (!c) return;
    try {
      if (c.state === 'suspended') c.resume();
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      var t0 = c.currentTime + (start || 0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }

  function sndCorrect() {
    beep(784, 0, 0.09, 'sine', 0.11);
    beep(1046, 0.09, 0.12, 'sine', 0.1);
  }
  function sndWrong() {
    beep(196, 0, 0.16, 'triangle', 0.14);
    beep(147, 0.13, 0.18, 'triangle', 0.1);
  }
  function sndTap() {
    beep(520, 0, 0.05, 'sine', 0.06);
  }
  function sndWin() {
    beep(659, 0, 0.1, 'sine', 0.09);
    beep(784, 0.1, 0.1, 'sine', 0.09);
    beep(1046, 0.2, 0.2, 'sine', 0.1);
  }

  /* ======================= speech ======================= */
  function canSpeak() {
    return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  }

  var ttsStartedAt = 0;

  function speak(text) {
    if (!canSpeak()) return false;
    try {
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(text);
      u.onstart = function () {
        ttsStartedAt = Date.now();
      };
      u.lang = 'en-US';
      u.rate = 0.85;
      u.pitch = 1;
      var vs = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < vs.length; i++) {
        if (/^en([-_]|$)/i.test(vs[i].lang)) {
          u.voice = vs[i];
          break;
        }
      }
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  }

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  /* ======================= exercise builders ======================= */
  function optsFor(correctText, field, pool, n) {
    var seen = {};
    seen[correctText] = 1;
    var cands = shuffle(pool)
      .map(function (it) {
        return it[field];
      })
      .filter(function (t) {
        if (!t || seen[t]) return false;
        seen[t] = 1;
        return true;
      });
    var out = cands.slice(0, n - 1);
    out.push(correctText);
    return shuffle(out);
  }

  function mcExercise(item, mode, pool) {
    var en2ar = mode === 'en2ar';
    var answerText = en2ar ? item.ar : item.en;
    var options = optsFor(answerText, en2ar ? 'ar' : 'en', pool, 4);
    return {
      type: 'mc',
      mode: mode,
      prompt: en2ar ? item.en : item.ar,
      promptLang: en2ar ? 'en' : 'ar',
      speak: en2ar ? item.en : null,
      options: options.map(function (t) {
        return { text: t, lang: en2ar ? 'ar' : 'en' };
      }),
      answer: options.indexOf(answerText)
    };
  }

  function listenExercise(item, pool) {
    var options = optsFor(item.en, 'en', pool, 4);
    return {
      type: 'listen',
      audio: item.en,
      options: options.map(function (t) {
        return { text: t, lang: 'en' };
      }),
      answer: options.indexOf(item.en)
    };
  }

  function sentenceExercise(s, pool) {
    var options = optsFor(s.en, 'en', pool, 3);
    return {
      type: 'sentence',
      prompt: s.ar,
      promptLang: 'ar',
      options: options.map(function (t) {
        return { text: t, lang: 'en' };
      }),
      answer: options.indexOf(s.en)
    };
  }

  function matchExercise(items) {
    var pairs = shuffle(items)
      .slice(0, 3)
      .map(function (it) {
        return { en: it.en, ar: it.ar };
      });
    return { type: 'match', pairs: pairs };
  }

  function buildExercises(lesson, unit) {
    var pool = unitItems(unit).concat(allItems());
    var ex = [];

    shuffle(lesson.items).forEach(function (it, i) {
      ex.push(mcExercise(it, i % 2 === 0 ? 'en2ar' : 'ar2en', pool));
    });

    ex.push(matchExercise(lesson.items));

    if (canSpeak()) {
      ex.push(listenExercise(shuffle(lesson.items)[0], pool));
    }

    if (lesson.sentences && lesson.sentences.length) {
      var s = lesson.sentences[Math.floor(Math.random() * lesson.sentences.length)];
      ex.push(sentenceExercise(s, allSentences()));
    }

    if (SR) {
      ex.push({ type: 'speak', word: shuffle(lesson.items)[0].en });
    }

    ex = shuffle(ex);
    if (ex[0].type !== 'mc') {
      for (var i = 1; i < ex.length; i++) {
        if (ex[i].type === 'mc') {
          var t = ex[0];
          ex[0] = ex[i];
          ex[i] = t;
          break;
        }
      }
    }
    return ex;
  }

  /* ======================= app shell ======================= */
  var app = document.getElementById('app');
  var screen = 'home';
  var L = null;
  var tickId = null;

  function clearTimers() {
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
  }

  function render() {
    clearTimers();
    if (screen === 'home') renderHome();
    else if (screen === 'progress') renderProgress();
    else if (screen === 'lesson') renderLesson();
    else if (screen === 'result') renderResult();
    try {
      window.scrollTo(0, 0);
    } catch (e) {}
  }

  function navBar(active) {
    return (
      '<nav class="nav"><div class="nav-in">' +
      '<button data-nav="home" class="' + (active === 'home' ? 'on' : '') + '"><span class="ic">🏠</span>تعلّم</button>' +
      '<button data-nav="progress" class="' + (active === 'progress' ? 'on' : '') + '"><span class="ic">📊</span>تقدّمي</button>' +
      '</div></nav>'
    );
  }

  function topChips() {
    return (
      '<header class="topbar">' +
      '<span class="chip streak"><span class="ic">🔥</span>' + state.streak + '</span>' +
      '<span class="chip xp"><span class="ic">⚡</span>' + state.xp + '</span>' +
      '</header>'
    );
  }

  /* ======================= home ======================= */
  function renderHome() {
    var h = topChips();
    h += '<div class="greet"><h1>أهلاً بيك 👋</h1><p>كل يوم شوية إنجليزي، وتبقى أحسن من إمبارح.</p></div>';

    DATA.units.forEach(function (unit, ui) {
      h += '<section class="unit">';
      h +=
        '<div class="unit-head" style="background:' + unit.color + ';box-shadow:0 4px 0 ' + unit.colorDark + '">' +
        '<div class="unit-kicker">الوحدة ' + (ui + 1) + '</div>' +
        '<div class="unit-title">' + esc(unit.title) + '</div>' +
        '<div class="unit-sub">' + esc(unit.subtitle) + '</div>' +
        '</div>';

      h += '<div class="path">';
      unit.lessons.forEach(function (l, li) {
        var done = !!state.done[l.id];
        var unlocked = isUnlocked(l.id);
        var current = unlocked && !done;
        var dx = [0, 36, 0, -36][li % 4];
        var cls = done ? 'done' : unlocked ? 'current' : 'locked';
        var inner = done
          ? '✓'
          : unlocked
          ? esc(l.icon)
          : '<span class="node-ic grey">' + esc(l.icon) + '</span><span class="lock-badge">🔒</span>';
        h += '<div class="node-wrap ' + (unlocked ? '' : 'locked') + '" style="--dx:' + dx + 'px">';
        if (current) h += '<div class="start-bubble">ابدأ</div>';
        h +=
          '<button class="node ' + cls + '" data-lesson="' + l.id + '" aria-label="' +
          esc(l.title) + (done ? ' — مكتمل' : unlocked ? '' : ' — مقفول') + '">' + inner + '</button>';
        h += '<div class="node-label">' + esc(l.title) + '</div>';
        h += '</div>';
      });
      h += '</div>';
      h += '</section>';
    });

    h += navBar('home');
    app.innerHTML = h;
    bindHome();
  }

  function bindHome() {
    app.querySelectorAll('[data-lesson]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-lesson');
        if (!isUnlocked(id)) {
          toast('خلّص الدرس اللي قبله الأول');
          return;
        }
        startLesson(id);
      });
    });
    app.querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', function () {
        screen = b.getAttribute('data-nav');
        render();
      });
    });
  }

  /* ======================= lesson ======================= */
  function startLesson(id) {
    var pos = lessonPos(id);
    if (pos < 0) return;
    var rec = ALL[pos];
    L = {
      lessonId: id,
      lesson: rec.lesson,
      unit: rec.unit,
      exercises: buildExercises(rec.lesson, rec.unit),
      i: 0,
      correct: 0,
      wrong: 0,
      selected: null,
      checked: false,
      lastOk: false,
      lastAnswer: '',
      match: null,
      speakState: null,
      revealed: false
    };
    screen = 'lesson';
    render();
  }

  function renderLesson() {
    var ex = L.exercises[L.i];
    var prog = Math.round((L.i / L.exercises.length) * 100);
    var h = '<div class="lesson">';
    h +=
      '<header class="lesson-top">' +
      '<button class="xbtn" data-act="quit" aria-label="اقفل الدرس">✕</button>' +
      '<div class="lbar"><div class="lbar-fill" style="width:' + prog + '%"></div></div>' +
      '</header>';
    h += '<div class="qwrap">' + questionHtml(ex) + '</div>';
    h += footHtml(ex);
    h += '</div>';
    app.innerHTML = h;
    bindLesson(ex);

    if (ex.type === 'listen') {
      setTimeout(function () {
        if (!speak(ex.audio) && L && !L.revealed) {
          L.revealed = true;
          if (screen === 'lesson') render();
        }
      }, 320);
      setTimeout(function () {
        if (!L || screen !== 'lesson' || L.exercises[L.i] !== ex || L.revealed) return;
        if (Date.now() - ttsStartedAt > 900) {
          L.revealed = true;
          render();
        }
      }, 2200);
    }
  }

  function questionHtml(ex) {
    if (ex.type === 'mc') {
      var isEn = ex.promptLang === 'en';
      var h = '<div class="q">';
      h += '<div class="q-instr">' + (isEn ? 'اختر المعنى بالعربي' : 'اختر الكلمة بالإنجليزي') + '</div>';
      h += '<div class="q-prompt">';
      if (isEn) h += '<button class="speaker" data-act="play" aria-label="اسمع الكلمة">🔊</button>';
      h += '<span class="' + (isEn ? 'en' : '') + '"' + (isEn ? ' dir="ltr"' : '') + '>' + esc(ex.prompt) + '</span>';
      h += '</div>';
      h += '<div class="opts">';
      ex.options.forEach(function (o, i) {
        h += optHtml(o, i, ex);
      });
      h += '</div></div>';
      return h;
    }

    if (ex.type === 'sentence') {
      var s = '<div class="q">';
      s += '<div class="q-instr">اختر الترجمة الصحيحة للجملة</div>';
      s += '<div class="q-prompt ar">' + esc(ex.prompt) + '</div>';
      s += '<div class="opts">';
      ex.options.forEach(function (o, i) {
        s += optHtml(o, i, ex);
      });
      s += '</div></div>';
      return s;
    }

    if (ex.type === 'listen') {
      var l = '<div class="q">';
      l += '<div class="q-instr">اسمع واختار الكلمة اللي سمعتها</div>';
      l += '<button class="speaker big" data-act="play" aria-label="اسمع تاني">🔊</button>';
      if (L.revealed) {
        l += '<div class="q-prompt en" dir="ltr" style="justify-content:center;font-size:26px">' + esc(ex.audio) + '</div>';
      }
      l += '<div class="opts">';
      ex.options.forEach(function (o, i) {
        l += optHtml(o, i, ex);
      });
      l += '</div>';
      l += '<button class="linkbtn" data-act="reveal">مش سامع؟ اعرض الكلمة</button>';
      l += '</div>';
      return l;
    }

    if (ex.type === 'speak') {
      var st = L.speakState || {};
      var sp = '<div class="q">';
      sp += '<div class="q-instr">انطق الكلمة دي بالإنجليزي</div>';
      sp += '<div class="q-prompt en center" dir="ltr">' + esc(ex.word) + '</div>';
      sp += '<button class="mic' + (st.listening ? ' rec' : '') + '" data-act="mic" aria-label="ابدأ الكلام">🎤</button>';
      sp += '<div class="mic-hint">' + esc(st.hint || 'دوس على المايك وكرّر الكلمة') + '</div>';
      sp += '<button class="linkbtn" data-act="skip-speak">مش عايز أنطق دلوقتي</button>';
      sp += '</div>';
      return sp;
    }

    if (ex.type === 'match') {
      var m = L.match || { matched: {}, selAr: null, selEn: null, bad: {} };
      var mh = '<div class="q">';
      mh += '<div class="q-instr">وصّل كل كلمة إنجليزي بمعناها العربي</div>';
      mh += '<div class="match"><div class="mcol">';
      var arOrder = shuffle(ex.pairs);
      arOrder.forEach(function (p) {
        mh +=
          '<button class="mbtn' +
          (m.matched[p.ar] ? ' ok' : '') +
          (m.selAr === p.ar ? ' sel' : '') +
          (m.bad[p.ar] ? ' bad' : '') +
          '" data-side="ar" data-key="' + esc(p.ar) + '">' + esc(p.ar) + '</button>';
      });
      mh += '</div><div class="mcol">';
      var enOrder = shuffle(ex.pairs);
      enOrder.forEach(function (p) {
        mh +=
          '<button class="mbtn' +
          (m.matched[p.en] ? ' ok' : '') +
          (m.selEn === p.en ? ' sel' : '') +
          (m.bad[p.en] ? ' bad' : '') +
          '" data-side="en" data-key="' + esc(p.en) + '"><span class="en" dir="ltr">' + esc(p.en) + '</span></button>';
      });
      mh += '</div></div></div>';
      return mh;
    }
    return '';
  }

  function optHtml(o, i, ex) {
    var cls = 'opt';
    if (L.checked) {
      if (i === ex.answer) cls += ' correct';
      else if (i === L.selected) cls += ' wrong';
      else cls += ' dim';
    } else if (i === L.selected) {
      cls += ' sel';
    }
    return (
      '<button class="' + cls + '" data-opt="' + i + '">' +
      '<span class="' + (o.lang === 'en' ? 'en' : '') + '"' + (o.lang === 'en' ? ' dir="ltr"' : '') + '>' +
      esc(o.text) + '</span></button>'
    );
  }

  function footHtml(ex) {
    var h = '<footer class="foot' + (L.checked ? (L.lastOk ? ' ok' : ' bad') : '') + '"><div class="foot-in">';
    if (L.checked) {
      h += '<div class="fb-title">' + (L.lastOk ? 'إجابة صح 👏' : 'الإجابة الصح:') + '</div>';
      if (!L.lastOk) h += '<div class="fb-sub">' + L.lastAnswer + '</div>';
      else h += '<div class="fb-sub">كمّل كده.</div>';
      h +=
        '<button class="btn' + (L.lastOk ? '' : ' solid-red') + '" data-act="next">' +
        (L.i === L.exercises.length - 1 ? 'خلّص الدرس' : 'متابعة') + '</button>';
    } else if (ex.type === 'match') {
      h += '<div class="hint">لما تخلّص التوصيل، الدرس يكمّل لوحده</div>';
    } else if (ex.type === 'speak') {
      h += '<div class="hint">المايك مش إجباري — تقدر تتخطى</div>';
    } else {
      h +=
        '<button class="btn" data-act="check"' + (L.selected === null ? ' disabled' : '') + '>تحقّق</button>';
    }
    h += '</div></footer>';
    return h;
  }

  function bindLesson(ex) {
    app.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-act');
        if (act === 'play') {
          sndTap();
          if (!speak(ex.audio || ex.prompt)) {
            toast('الصوت مش شغال على المتصفح ده');
            L.revealed = true;
            render();
          }
        } else if (act === 'reveal') {
          L.revealed = true;
          render();
        } else if (act === 'quit') {
          if (window.confirm('تحب تسيب الدرس؟ التقدم في الدرس ده مش هيتحفظ.')) {
            L = null;
            screen = 'home';
            render();
          }
        } else if (act === 'check') {
          checkAnswer(ex);
        } else if (act === 'next') {
          nextExercise();
        } else if (act === 'mic') {
          startSpeak(ex);
        } else if (act === 'skip-speak') {
          L.speakState = null;
          nextExercise();
        }
      });
    });

    app.querySelectorAll('[data-opt]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (L.checked) return;
        var i = parseInt(b.getAttribute('data-opt'), 10);
        if (L.selected === i) return;
        L.selected = i;
        sndTap();
        render();
      });
    });

    app.querySelectorAll('[data-side]').forEach(function (b) {
      b.addEventListener('click', function () {
        handleMatch(ex, b.getAttribute('data-side'), b.getAttribute('data-key'));
      });
    });
  }

  function checkAnswer(ex) {
    if (L.selected === null || L.checked) return;
    var ok = L.selected === ex.answer;
    L.checked = true;
    L.lastOk = ok;
    if (ok) {
      L.correct++;
      sndCorrect();
    } else {
      L.wrong++;
      sndWrong();
      L.lastAnswer = '<span dir="ltr">' + esc(ex.options[ex.answer].text) + '</span>';
    }
    render();
  }

  function nextExercise() {
    if (L.i >= L.exercises.length - 1) {
      finishLesson();
      return;
    }
    L.i++;
    L.selected = null;
    L.checked = false;
    L.match = null;
    L.speakState = null;
    L.revealed = false;
    render();
  }

  /* ---------- matching ---------- */
  function handleMatch(ex, side, key) {
    if (!L.match) L.match = { matched: {}, selAr: null, selEn: null, bad: {} };
    var m = L.match;
    if (m.matched[key]) return;

    if (side === 'ar') m.selAr = m.selAr === key ? null : key;
    else m.selEn = m.selEn === key ? null : key;
    sndTap();

    if (m.selAr && m.selEn) {
      var pair = null;
      ex.pairs.forEach(function (p) {
        if (p.ar === m.selAr && p.en === m.selEn) pair = p;
      });
      if (pair) {
        m.matched[pair.ar] = 1;
        m.matched[pair.en] = 1;
        m.selAr = null;
        m.selEn = null;
        sndCorrect();
        var total = ex.pairs.length;
        var got = 0;
        ex.pairs.forEach(function (p) {
          if (m.matched[p.ar]) got++;
        });
        if (got === total) {
          L.checked = true;
          L.lastOk = true;
          L.correct++;
          render();
          setTimeout(function () {
            if (screen === 'lesson' && L.checked) nextExercise();
          }, 900);
          return;
        }
        render();
        return;
      }
      m.bad[m.selAr] = 1;
      m.bad[m.selEn] = 1;
      m.selAr = null;
      m.selEn = null;
      L.wrong++;
      sndWrong();
      render();
      setTimeout(function () {
        if (L && L.match) {
          L.match.bad = {};
          if (screen === 'lesson') render();
        }
      }, 420);
      return;
    }
    render();
  }

  /* ---------- pronunciation ---------- */
  function startSpeak(ex) {
    if (!SR) {
      toast('النطق مش مدعوم على المتصفح ده');
      return;
    }
    var rec;
    try {
      rec = new SR();
    } catch (e) {
      toast('مش قادر أشغّل المايك');
      return;
    }
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    L.speakState = { listening: true, hint: 'اتكلم دلوقتي…' };
    render();

    var done = false;
    function finish(hint) {
      if (done) return;
      done = true;
      L.speakState = { listening: false, hint: hint };
      render();
    }

    rec.onresult = function (ev) {
      var said = '';
      try {
        for (var i = 0; i < ev.results[0].length; i++) said += ' ' + ev.results[0][i].transcript;
      } catch (e) {}
      said = said.toLowerCase().replace(/[^a-z\s']/g, ' ').replace(/\s+/g, ' ').trim();
      var target = ex.word.toLowerCase();
      if (said.indexOf(target) >= 0) {
        L.speakState = null;
        L.checked = true;
        L.lastOk = true;
        L.correct++;
        sndCorrect();
        render();
        setTimeout(function () {
          if (screen === 'lesson' && L.checked) nextExercise();
        }, 800);
      } else {
        L.speakState = { listening: false, hint: 'مسمعتكش واضح، جرّب تاني' };
        render();
      }
    };
    rec.onerror = function (ev) {
      var msg = ev && ev.error === 'not-allowed' ? 'لازم تسمح بالمايك من المتصفح' : 'مش قادر أسمع، جرّب تاني';
      finish(msg);
    };
    rec.onend = function () {
      if (!done) finish('مسمعتش حاجة، دوس وجرّب تاني');
    };
    try {
      rec.start();
    } catch (e) {
      finish('مش قادر أشغّل المايك');
    }
  }

  /* ---------- finish ---------- */
  function finishLesson() {
    var acc = Math.round((L.correct / Math.max(1, L.correct + L.wrong)) * 100);
    var perfect = L.wrong === 0;
    var xp = L.correct * XP_PER_CORRECT + (perfect ? XP_LESSON_BONUS : 0);
    state.xp += xp;
    var prev = state.done[L.lessonId];
    var best = Math.max(acc, prev && prev.best ? prev.best : 0);
    state.done[L.lessonId] = { at: new Date().toISOString(), acc: acc, best: best };
    touchDay();
    save();
    L.result = { xp: xp, acc: acc, perfect: perfect, streak: state.streak };
    sndWin();
    screen = 'result';
    render();
  }

  function renderResult() {
    var r = L.result;
    var h = '<div class="result">';
    h += '<div class="emoji">' + (r.perfect ? '🏆' : '🎉') + '</div>';
    h += '<h2>' + (r.perfect ? 'درس كامل من غير غلط!' : 'تمام! خلّصت الدرس') + '</h2>';
    h += '<p>' + esc(L.lesson.title) + ' — الوحدة ' + esc(L.unit.title) + '</p>';
    h += '<div class="pills">';
    h += '<div class="pill g"><b>' + ltr('+' + r.xp) + '</b>نقاط</div>';
    h += '<div class="pill b"><b>' + ltr(r.acc + '%') + '</b>دقة</div>';
    h += '<div class="pill y"><b>' + r.streak + '</b>سلسلة أيام</div>';
    h += '</div>';
    h += '<button class="btn" data-act="home">متابعة</button>';
    h += '<div style="height:10px"></div>';
    h += '<button class="btn ghost small" data-act="again">عيد الدرس تاني</button>';
    h += '</div>';
    app.innerHTML = h;
    app.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-act');
        if (a === 'home') {
          L = null;
          screen = 'home';
          render();
        } else if (a === 'again') {
          startLesson(L.lessonId);
        }
      });
    });
  }

  /* ======================= progress ======================= */
  function renderProgress() {
    var level = 1 + Math.floor(state.xp / LEVEL_STEP);
    var into = state.xp % LEVEL_STEP;
    var pct = Math.round((into / LEVEL_STEP) * 100);
    var dn = doneCount();

    var h = topChips();
    h += '<div class="page">';
    h += '<h2>تقدّمي</h2>';

    h += '<div class="card">';
    h += '<div class="lvl-top"><div><div class="lvl-sub">مستواك</div><div class="lvl-num">المستوى ' + level + '</div></div>';
    h += '<div class="lvl-sub">' + ltr(into + ' / ' + LEVEL_STEP) + ' نقطة</div></div>';
    h += '<div class="bar"><div style="width:' + pct + '%"></div></div>';
    h += '<div class="note">كل ' + LEVEL_STEP + ' نقطة تطلع مستوى جديد.</div>';
    h += '</div>';

    h += '<div class="stats">';
    h += '<div class="stat"><div class="k">🔥 السلسلة</div><div class="v">' + state.streak + ' يوم</div></div>';
    h += '<div class="stat"><div class="k">⚡ النقاط</div><div class="v">' + state.xp + '</div></div>';
    h += '<div class="stat"><div class="k">✅ دروس مكتملة</div><div class="v">' + ltr(dn + ' / ' + ALL.length) + '</div></div>';
    h += '</div>';

    h += '<h2>الدروس</h2>';
    DATA.units.forEach(function (unit) {
      h += '<div class="card">';
      h += '<div class="urow"><div class="nm" style="color:' + unit.color + '">' + esc(unit.title) + '</div><div class="sub">' + unit.lessons.length + ' دروس</div></div>';
      unit.lessons.forEach(function (l) {
        var d = state.done[l.id];
        h += '<div class="urow">';
        h += '<div><div class="nm">' + esc(l.title) + '</div>';
        h += '<div class="sub">' + (d ? 'أفضل دقة ' + ltr(d.best + '%') : 'لسه مبدوء') + '</div></div>';
        h += '<div class="tick' + (d ? ' ok' : '') + '">' + (d ? '✓' : '•') + '</div>';
        h += '</div>';
      });
      h += '</div>';
    });

    h += '<h2>الإعدادات</h2>';
    h += '<div class="card">';
    h += '<div class="rowbtns"><div class="lbl">أصوات التنبيه</div>';
    h += '<button class="switch' + (state.sound ? ' on' : '') + '" data-act="sound" aria-label="تشغيل أو إيقاف الأصوات"></button></div>';
    h += '<div class="note">أصوات قصيرة بس عند الصح والغلط، مفيش موسيقى.</div>';
    h += '</div>';

    h += '<div class="card">';
    h += '<div class="rowbtns"><div class="lbl">أضف التطبيق للشاشة الرئيسية</div></div>';
    h += '<div class="note">أندرويد (كروم): من قائمة المتصفح ← «إضافة إلى الشاشة الرئيسية».<br>آيفون (سفاري): زرار المشاركة ← «إضافة إلى الشاشة الرئيسية». بعد كده يفتح زي أي تطبيق.</div>';
    h += '</div>';

    h += '<div class="card">';
    h += '<button class="btn danger small" data-act="reset">امسح تقدمي وابدأ من الأول</button>';
    h += '<div class="note">ده بيمسح النقاط والسلسلة والدروس المكتملة من الجهاز.</div>';
    h += '</div>';

    h += '</div>';
    h += navBar('progress');

    app.innerHTML = h;

    app.querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', function () {
        screen = b.getAttribute('data-nav');
        render();
      });
    });
    var sw = app.querySelector('[data-act="sound"]');
    if (sw) {
      sw.addEventListener('click', function () {
        state.sound = !state.sound;
        save();
        render();
      });
    }
    var rs = app.querySelector('[data-act="reset"]');
    if (rs) {
      rs.addEventListener('click', function () {
        if (window.confirm('متأكد؟ ده هيمسح كل تقدمك.')) {
          try {
            localStorage.removeItem(KEY);
          } catch (e) {}
          state = {
            v: 1,
            xp: 0,
            streak: 0,
            lastDay: null,
            done: {},
            sound: state.sound
          };
          save();
          render();
        }
      });
    }
  }

  /* ======================= boot ======================= */
  if (canSpeak()) {
    try {
      window.speechSynthesis.getVoices();
    } catch (e) {}
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) render();
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  render();
})();
