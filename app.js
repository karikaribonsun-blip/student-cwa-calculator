/* ===== Scholar — CWA Calculator & Tracker ===== */
/* Grade point uses the KNUST simple 5-point scale by default:
   A=4, B=3, C=2, D=1, F=0. Scores map to grades via ranges. */

const STORAGE_KEY = 'scholar-cwa-data-v1';

const DEFAULT_SCALE = [
  { grade: 'A', min: 70, max: 100, point: 4 },
  { grade: 'B', min: 60, max: 69, point: 3 },
  { grade: 'C', min: 50, max: 59, point: 2 },
  { grade: 'D', min: 40, max: 49, point: 1 },
  { grade: 'F', min: 0, max: 39, point: 0 },
];
/* Score ranges match the spec: A 70–100, B 60–69, C 50–59, D 40–49, F 0–39.
   ("B=60-60" in the note is treated as B 60–69 to avoid a gap at 61–69.) */

let state = loadState();
let editingSemesterId = null;
let currentView = 'dashboard';
let toastTimer = null;

/* ===== Persistence ===== */
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        profile: parsed.profile || { name: 'Student', school: '', programme: '' },
        scale: Array.isArray(parsed.scale) && parsed.scale.length ? parsed.scale : clone(DEFAULT_SCALE),
        semesters: Array.isArray(parsed.semesters) ? parsed.semesters : [],
      };
    }
  } catch (e) { console.warn('Could not load saved data', e); }
  return { profile: { name: 'Student', school: '', programme: '' }, scale: clone(DEFAULT_SCALE), semesters: [] };
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { console.warn('Could not save data', e); }
}

function clone(v) { return JSON.parse(JSON.stringify(v)); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ===== Calculations ===== */
function gradeForScore(score) {
  if (score === '' || isNaN(score)) return null;
  const s = Number(score);
  if (s > 100 || s < 0) return null;
  return state.scale.find(g => s >= Number(g.min) && s <= Number(g.max)) || state.scale[state.scale.length - 1];
}

function courseStats(course) {
  const credits = Number(course.credits) || 0;
  const grade = gradeForScore(course.score);
  return {
    credits,
    point: grade ? Number(grade.point) : 0,
    weighted: credits * (grade ? Number(grade.point) : 0),
    grade,
  };
}

function semesterStats(sem) {
  let credits = 0, weighted = 0, counted = 0;
  (sem.courses || []).forEach(c => {
    const s = courseStats(c);
    if (c.score !== '' && c.score !== null && c.score !== undefined && s.grade) {
      credits += s.credits; weighted += s.weighted; counted++;
    }
  });
  return {
    credits,
    gpa: credits ? weighted / credits : 0,
    courseCount: (sem.courses || []).length,
    gradedCount: counted,
  };
}

function cumulativeStats() {
  let credits = 0, weighted = 0, courses = 0;
  const perSem = state.semesters.map(sem => {
    const st = semesterStats(sem);
    credits += st.credits; weighted += st.gpa * st.credits; courses += st.courseCount;
    return { sem, ...st };
  });
  return { credits, cwa: credits ? weighted / credits : 0, courses, perSem };
}

function classification(gpa) {
  if (gpa >= 3.5) return 'First Class';
  if (gpa >= 2.5) return 'Second Class (Upper)';
  if (gpa >= 1.5) return 'Second Class (Lower)';
  if (gpa >= 1.0) return 'Third Class';
  if (gpa > 0) return 'Pass';
  return '—';
}

function fmt(n) { return Number(n).toFixed(2); }

/* ===== View switching ===== */
function switchView(view) {
  currentView = view;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-' + view).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === view));

  const titles = {
    dashboard: ['OVERVIEW', `Good day, ${state.profile.name || 'Student'} 👋`, 'Here’s a snapshot of your academic performance.'],
    semesters: ['ACADEMIC RECORD', 'Semesters & courses', 'Add your courses and scores — results update instantly.'],
    settings: ['PREFERENCES', 'Settings', 'Manage your profile and grading scale.'],
  };
  const [e, t, s] = titles[view];
  document.getElementById('pageEyebrow').textContent = e;
  document.getElementById('pageTitle').textContent = t;
  document.getElementById('pageSubtitle').textContent = s;
  renderAll();
}

/* ===== Rendering ===== */
function renderAll() {
  document.getElementById('studentNameDisplay').textContent = state.profile.name || 'Student';
  const school = state.profile.school || '';
  document.getElementById('schoolNameDisplay').textContent = school || 'Your School';
  document.getElementById('schoolLine').textContent = school;
  renderDashboard();
  renderSemesters();
  renderSettings();
}

function renderDashboard() {
  const cum = cumulativeStats();
  const perSem = cum.perSem.filter(x => x.credits > 0);

  document.getElementById('cwaValue').textContent = fmt(cum.cwa);
  document.getElementById('cwaClass').textContent = classification(cum.cwa);
  document.getElementById('cwaProgress').style.width = Math.min(cum.cwa / 4 * 100, 100) + '%';
  document.getElementById('creditsValue').textContent = cum.credits;
  document.getElementById('coursesValue').textContent = `${cum.courses} course${cum.courses === 1 ? '' : 's'} recorded`;

  if (perSem.length >= 2) {
    const delta = perSem[perSem.length - 1].gpa - perSem[perSem.length - 2].gpa;
    const trend = document.getElementById('cwaTrend');
    trend.textContent = (delta >= 0 ? '▲ +' : '▼ ') + fmt(delta) + ' vs last sem';
    trend.style.color = delta >= 0 ? 'var(--green)' : 'var(--red)';
  } else {
    document.getElementById('cwaTrend').textContent = '—';
    document.getElementById('cwaTrend').style.color = '';
  }

  const latest = perSem[perSem.length - 1];
  document.getElementById('latestSemLabel').textContent = latest ? shortName(latest.sem.name) : '—';
  document.getElementById('semGpaValue').textContent = latest ? fmt(latest.gpa) : '0.00';
  document.getElementById('semClass').textContent = latest ? classification(latest.gpa) : '—';

  const best = [...perSem].sort((a, b) => b.gpa - a.gpa || b.credits - a.credits)[0];
  document.getElementById('bestValue').textContent = best ? fmt(best.gpa) : '0.00';
  document.getElementById('bestLabel').textContent = best ? shortName(best.sem.name) : '—';

  renderChart(perSem);
  renderDistribution();
  renderRecent(perSem);
}

function shortName(name) {
  return name.length > 18 ? name.slice(0, 17) + '…' : name;
}

function renderChart(perSem) {
  const wrap = document.getElementById('chartBars');
  const empty = document.getElementById('chartEmpty');
  wrap.innerHTML = '';
  if (!perSem.length) { empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  const max = Math.max(4, ...perSem.map(x => x.gpa));
  const bestGpa = Math.max(...perSem.map(x => x.gpa));
  perSem.forEach(x => {
    const col = document.createElement('div');
    col.className = 'bar-col';
    col.innerHTML = `
      <span class="bar-value">${fmt(x.gpa)}</span>
      <div class="bar-fill ${x.gpa === bestGpa ? 'best' : ''}" style="height:${Math.max((x.gpa / max) * 100, 4)}%"></div>
      <span class="bar-label">${escapeHtml(shortName(x.sem.name))}</span>`;
    col.title = `${x.sem.name}: GPA ${fmt(x.gpa)}`;
    wrap.appendChild(col);
  });
}

function renderDistribution() {
  const box = document.getElementById('distribution');
  const counts = {};
  state.scale.forEach(g => counts[g.grade] = 0);
  state.semesters.forEach(sem => (sem.courses || []).forEach(c => {
    const g = gradeForScore(c.score);
    if (g) counts[g.grade] = (counts[g.grade] || 0) + 1;
  }));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const colors = { A: '#19a974', B: '#5b6ef5', C: '#e8a33d', D: '#e5534b', F: '#b32d28' };
  box.innerHTML = state.scale.map(g => {
    const pct = total ? (counts[g.grade] / total) * 100 : 0;
    return `<div class="dist-row">
      <span class="dist-grade">${escapeHtml(g.grade)}</span>
      <div class="dist-track"><div class="dist-fill" style="width:${pct}%;background:${colors[g.grade] || '#8e9bb8'}"></div></div>
      <span class="dist-count">${counts[g.grade] || 0}</span>
    </div>`;
  }).join('');
}

function renderRecent(perSem) {
  const body = document.getElementById('recentBody');
  const recent = [...perSem].reverse().slice(0, 4);
  if (!recent.length) {
    body.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:26px">No semester results yet.</td></tr>';
    return;
  }
  let running = 0, runCredits = 0;
  const ordered = [...perSem];
  body.innerHTML = ordered.reverse().slice(0, 4).map(x => {
    running += x.gpa * x.credits; runCredits += x.credits;
    return `<tr>
      <td><div class="sem-name">${escapeHtml(x.sem.name)}</div><div class="sem-meta">${escapeHtml(x.sem.level || '')} Level · ${escapeHtml(x.sem.type || '')}</div></td>
      <td>${x.courseCount}</td>
      <td>${x.credits}</td>
      <td><span class="gpa-pill ${x.gpa >= 3.0 ? 'good' : ''}">${fmt(x.gpa)}</span></td>
      <td>${fmt(runCredits ? running / runCredits : 0)}</td>
      <td><button class="mini-btn" data-open-sem="${x.sem.id}" title="Open semester">→</button></td>
    </tr>`;
  }).join('');
}

function renderSemesters() {
  const list = document.getElementById('semesterList');
  const empty = document.getElementById('semesterEmpty');
  if (!state.semesters.length) { list.innerHTML = ''; empty.style.display = 'block'; return; }
  empty.style.display = 'none';

  list.innerHTML = [...state.semesters].reverse().map(sem => {
    const st = semesterStats(sem);
    const rows = (sem.courses || []).map(c => {
      const cs = courseStats(c);
      return `<tr>
        <td><strong>${escapeHtml(c.code || '—')}</strong></td>
        <td>${escapeHtml(c.title || '—')}</td>
        <td>${cs.credits}</td>
        <td>${c.score === '' || c.score == null ? '—' : escapeHtml(String(c.score))}</td>
        <td>${cs.grade ? `<span class="grade-chip grade-${cs.grade.grade}">${escapeHtml(cs.grade.grade)}</span>` : '—'}</td>
        <td><button class="mini-btn" data-edit-course="${c.id}" data-sem="${sem.id}" title="Edit course">✎</button>
            <button class="mini-btn danger" data-del-course="${c.id}" data-sem="${sem.id}" title="Delete course">✕</button></td>
      </tr>`;
    }).join('');

    return `<article class="sem-card">
      <div class="sem-card-head">
        <div class="sem-card-title">
          <h3>${escapeHtml(sem.name)}</h3>
          <p>${escapeHtml(sem.level || '')} Level · ${escapeHtml(sem.type || '')} semester · ${st.courseCount} course${st.courseCount === 1 ? '' : 's'}</p>
        </div>
        <div class="sem-card-actions">
          <div class="sem-metric"><strong>${fmt(st.gpa)}</strong><span>Semester GPA</span></div>
          <button class="add-course-btn" data-add-course="${sem.id}">+ Add course</button>
          <button class="mini-btn" data-edit-sem="${sem.id}" title="Edit semester">✎</button>
          <button class="mini-btn danger" data-del-sem="${sem.id}" title="Delete semester">✕</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="course-table">
          <thead><tr><th>Code</th><th>Title</th><th>Credits</th><th>Score</th><th>Grade</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:18px">No courses yet. Add one to see results.</td></tr>'}
            ${rows ? `<tr class="sem-total-row"><td colspan="2">Semester total</td><td>${st.credits}</td><td>—</td><td>${fmt(st.gpa)}</td><td></td></tr>` : ''}
          </tbody>
        </table>
      </div>
    </article>`;
  }).join('');
}

function renderSettings() {
  document.getElementById('settingsName').value = state.profile.name || '';
  document.getElementById('settingsSchool').value = state.profile.school || '';
  document.getElementById('settingsProgramme').value = state.profile.programme || '';
  const editor = document.getElementById('gradeScaleEditor');
  editor.innerHTML = `
    <div class="scale-head"><span></span><span>Min score</span><span>Max score</span><span>Point</span></div>
    ${state.scale.map((g, i) => `<div class="scale-row">
      <label>${escapeHtml(g.grade)}</label>
      <input type="number" data-scale="${i}" data-key="min" value="${g.min}" min="0" max="100" />
      <input type="number" data-scale="${i}" data-key="max" value="${g.max}" min="0" max="100" />
      <input type="number" data-scale="${i}" data-key="point" value="${g.point}" min="0" max="5" step="0.1" />
    </div>`).join('')}`;
}

/* ===== Modals ===== */
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function openSemesterModal(sem) {
  editingSemesterId = sem ? sem.id : null;
  document.getElementById('semesterModalTitle').textContent = sem ? 'Edit semester' : 'New semester';
  document.getElementById('semName').value = sem ? sem.name : '';
  document.getElementById('semLevel').value = sem ? sem.level : '300';
  document.getElementById('semType').value = sem ? sem.type : 'First';
  openModal('semesterModal');
  setTimeout(() => document.getElementById('semName').focus(), 50);
}

function saveSemester() {
  const name = document.getElementById('semName').value.trim();
  if (!name) { toast('Please enter a semester name.'); return; }
  const data = {
    name,
    level: document.getElementById('semLevel').value,
    type: document.getElementById('semType').value,
  };
  if (editingSemesterId) {
    const sem = state.semesters.find(s => s.id === editingSemesterId);
    if (sem) Object.assign(sem, data);
    toast('Semester updated.');
  } else {
    state.semesters.push({ id: uid(), ...data, courses: [] });
    toast('Semester added.');
  }
  saveState(); closeModal('semesterModal'); renderAll();
}

function openCourseModal(semId, course) {
  document.getElementById('courseSemesterId').value = semId;
  document.getElementById('courseId').value = course ? course.id : '';
  document.getElementById('courseModalTitle').textContent = course ? 'Edit course' : 'Add course';
  document.getElementById('courseCode').value = course ? course.code : '';
  document.getElementById('courseTitle').value = course ? course.title : '';
  document.getElementById('courseCredits').value = course ? course.credits : 3;
  document.getElementById('courseScore').value = course && course.score !== '' ? course.score : '';
  updateCourseGrade();
  openModal('courseModal');
  setTimeout(() => document.getElementById('courseCode').focus(), 50);
}

function updateCourseGrade() {
  const g = gradeForScore(document.getElementById('courseScore').value);
  document.getElementById('courseGrade').value = g ? `${g.grade} (${g.point} pt)` : 'Auto';
}

function saveCourse() {
  const semId = document.getElementById('courseSemesterId').value;
  const id = document.getElementById('courseId').value;
  const scoreRaw = document.getElementById('courseScore').value;
  const score = scoreRaw === '' ? '' : Number(scoreRaw);
  if (score !== '' && (score < 0 || score > 100)) { toast('Score must be between 0 and 100.'); return; }
  const data = {
    code: document.getElementById('courseCode').value.trim(),
    title: document.getElementById('courseTitle').value.trim(),
    credits: Number(document.getElementById('courseCredits').value) || 1,
    score,
  };
  const sem = state.semesters.find(s => s.id === semId);
  if (!sem) return;
  if (id) {
    const c = sem.courses.find(c => c.id === id);
    if (c) Object.assign(c, data);
    toast('Course updated.');
  } else {
    sem.courses.push({ id: uid(), ...data });
    toast('Course added.');
  }
  saveState(); closeModal('courseModal'); renderAll();
}

function deleteSemester(id) {
  const sem = state.semesters.find(s => s.id === id);
  if (!sem) return;
  if (!confirm(`Delete "${sem.name}" and all its courses?`)) return;
  state.semesters = state.semesters.filter(s => s.id !== id);
  saveState(); renderAll(); toast('Semester deleted.');
}

function deleteCourse(semId, courseId) {
  const sem = state.semesters.find(s => s.id === semId);
  if (!sem) return;
  if (!confirm('Delete this course?')) return;
  sem.courses = sem.courses.filter(c => c.id !== courseId);
  saveState(); renderAll(); toast('Course deleted.');
}

/* ===== Utilities ===== */
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'scholar-cwa-data.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Data exported.');
}

/* ===== Events ===== */
document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));

document.getElementById('newSemesterBtn').addEventListener('click', () => openSemesterModal());
document.getElementById('emptyAddBtn').addEventListener('click', () => openSemesterModal());
document.getElementById('viewAllBtn').addEventListener('click', () => switchView('semesters'));
document.getElementById('exportBtn').addEventListener('click', exportData);

document.getElementById('saveSemester').addEventListener('click', saveSemester);
document.getElementById('saveCourse').addEventListener('click', saveCourse);
document.getElementById('courseScore').addEventListener('input', updateCourseGrade);

document.getElementById('saveProfile').addEventListener('click', () => {
  state.profile.name = document.getElementById('settingsName').value.trim() || 'Student';
  state.profile.school = document.getElementById('settingsSchool').value.trim();
  state.profile.programme = document.getElementById('settingsProgramme').value.trim();
  saveState(); renderAll(); toast('Profile saved.');
});

document.getElementById('saveScale').addEventListener('click', () => {
  document.querySelectorAll('[data-scale]').forEach(input => {
    const i = Number(input.dataset.scale), key = input.dataset.key;
    state.scale[i][key] = Number(input.value);
  });
  saveState(); renderAll(); toast('Grading scale saved.');
});

document.getElementById('resetAll').addEventListener('click', () => {
  if (!confirm('Reset everything? This deletes all semesters, courses and settings.')) return;
  state = { profile: { name: 'Student', school: '', programme: '' }, scale: clone(DEFAULT_SCALE), semesters: [] };
  saveState(); renderAll(); toast('All data reset.');
});

document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
document.querySelectorAll('.modal-backdrop').forEach(bg => bg.addEventListener('click', e => { if (e.target === bg) bg.classList.remove('open'); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open')); });

// Event delegation for dynamic buttons
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.addCourse) openCourseModal(t.dataset.addCourse);
  if (t.dataset.editSem) {
    const sem = state.semesters.find(s => s.id === t.dataset.editSem);
    if (sem) openSemesterModal(sem);
  }
  if (t.dataset.delSem) deleteSemester(t.dataset.delSem);
  if (t.dataset.editCourse) {
    const sem = state.semesters.find(s => s.id === t.dataset.sem);
    const c = sem && sem.courses.find(c => c.id === t.dataset.editCourse);
    if (c) openCourseModal(sem.id, c);
  }
  if (t.dataset.delCourse) deleteCourse(t.dataset.sem, t.dataset.delCourse);
  if (t.dataset.openSem) switchView('semesters');
});

// Seed demo data on first run so the app is not empty
if (!localStorage.getItem(STORAGE_KEY)) {
  state.semesters = [
    {
      id: uid(), name: '2024/25 Semester 1', level: '200', type: 'First',
      courses: [
        { id: uid(), code: 'CSC 201', title: 'Discrete Structures', credits: 3, score: 68 },
        { id: uid(), code: 'CSC 203', title: 'Data Structures', credits: 3, score: 74 },
        { id: uid(), code: 'MATH 211', title: 'Applied Mathematics', credits: 3, score: 61 },
        { id: uid(), code: 'ENG 201', title: 'Communication Skills', credits: 2, score: 79 },
      ],
    },
    {
      id: uid(), name: '2024/25 Semester 2', level: '200', type: 'Second',
      courses: [
        { id: uid(), code: 'CSC 202', title: 'Digital Logic', credits: 3, score: 71 },
        { id: uid(), code: 'CSC 204', title: 'Database Systems', credits: 3, score: 66 },
        { id: uid(), code: 'STAT 211', title: 'Probability & Statistics', credits: 3, score: 58 },
      ],
    },
  ];
  saveState();
}

renderAll();
