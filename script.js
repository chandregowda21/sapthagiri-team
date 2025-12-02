/* script.js - full site logic: members, modal, search/filter, about doesn't require JS, contact form wiring, theme toggle */

/* Optional: add your Formspree endpoint here */
const FORMSPREE_ENDPOINT = ""; // e.g. "https://formspree.io/f/yourcode"

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

let MEMBERS = [];

/* fetch members.json */
async function fetchMembers() {
  try {
    const res = await fetch('members.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to load members.json');
    MEMBERS = await res.json();
    return MEMBERS;
  } catch (e) {
    console.error(e);
    MEMBERS = [];
    return [];
  }
}

/* debounce */
function debounce(fn, wait = 180) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), wait); }; }

/* theme toggle */
function initTheme() {
  const toggle = $('#themeToggle');
  if (!toggle) return;
  const saved = localStorage.getItem('theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', saved === 'dark' ? 'dark' : 'light');
  toggle.textContent = saved === 'dark' ? '☀️' : '🌙';
  toggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    toggle.textContent = next === 'dark' ? '☀️' : '🌙';
  });
}

/* render team grid */
async function renderTeamGrid() {
  const grid = $('#teamGrid');
  const skillFilterTop = $('#skillFilterTop');
  const memberCount = $('#memberCount');

  const members = await fetchMembers();
  memberCount.textContent = `— ${members.length}`;

  // compile skill counts
  const skillCount = {};
  members.forEach(m => (m.skills || []).forEach(s => skillCount[s] = (skillCount[s] || 0) + 1));

  // populate top filter
  if (skillFilterTop) {
    skillFilterTop.innerHTML = '<option value="">All skills</option>';
    Object.keys(skillCount).sort().forEach(s => {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = `${s} (${skillCount[s]})`;
      skillFilterTop.appendChild(opt);
    });
  }

  function cardHtml(m) {
    return `
      <a class="team-card" data-id="${m.id}" href="#" aria-label="Open ${m.name}">
        <img loading="lazy" src="${m.photo}" alt="${m.name}">
        <div>
          <h4 class="card-title">${m.name}</h4>
          <p class="muted">${m.role}</p>
          <p class="muted small">${m.location}</p>
        </div>
      </a>
    `;
  }

  function attachCards() {
    $$('.team-card').forEach(el => el.addEventListener('click', e => {
      e.preventDefault();
      openMemberModal(el.getAttribute('data-id'));
    }));
  }

  function render(list) {
    if (!list || !list.length) { grid.innerHTML = `<p class="muted">No members match your search/filter.</p>`; return; }
    grid.innerHTML = list.map(cardHtml).join('');
    attachCards();
  }

  // initial render
  render(members);

  // wire filtering (search in header not included here to keep simple)
  const apply = debounce(() => {
    const skill = (skillFilterTop && skillFilterTop.value) || '';
    let out = members.slice();
    if (skill) out = out.filter(m => (m.skills || []).includes(skill));
    render(out);
  }, 150);

  if (skillFilterTop) skillFilterTop.addEventListener('change', apply);
}

/* Modal & PDF viewer */
let modal, modalClose, modalLeft, modalRight, panel, pdfIFrame, downloadBtn, expandBtn, openNewTabBtn;

function openMemberModal(id) {
  const member = MEMBERS.find(m => m.id === id) || MEMBERS[0];
  if (!member) return;

  modalLeft.innerHTML = `
    <div class="profile-header">
      <img class="avatar-lg" src="${member.photo}" alt="${member.name}">
      <div>
        <h2 style="margin:0">${member.name}</h2>
        <div class="muted">${member.role} • ${member.location}</div>
        <p style="margin-top:8px">${member.summary || ''}</p>
        <div style="margin-top:8px"><strong>Email:</strong> <a href="mailto:${member.email}">${member.email}</a></div>
        <div class="muted" style="margin-top:6px"><strong>Phone:</strong> ${member.phone || '—'}</div>
      </div>
    </div>
    <h3 style="margin-top:12px">Skills</h3>
    <p>${(member.skills || []).join(' · ')}</p>
    <h3>Experience</h3>
    ${(member.experience || []).map(e => `<div class="exp"><strong>${e.title}</strong><div class="muted">${e.company||''} • ${e.period||''}</div><p>${e.desc||''}</p></div>`).join('')}
  `;

  if (downloadBtn) downloadBtn.href = member.pdf;
  if (openNewTabBtn) openNewTabBtn.href = member.pdf;
  if (pdfIFrame) pdfIFrame.src = member.pdf;

  panel.classList.remove('expanded');
  if (expandBtn) { expandBtn.dataset.expanded = 'false'; expandBtn.textContent = 'Expand PDF'; }

  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  modalClose.focus();
}

function closeModal() {
  if (!modal) return;
  panel.classList.remove('expanded');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (pdfIFrame) pdfIFrame.src = '';
  if (modalLeft) modalLeft.innerHTML = '';
  if (modalRight) modalRight.innerHTML = '<div id="pdfWrapper" class="pdf-wrapper"><iframe id="pdfIFrame" src="" title="Resume PDF"></iframe></div>';
  pdfIFrame = document.getElementById('pdfIFrame');
}

/* Contact form logic (validation + fallback) */
function initContactModule() {
  const form = document.getElementById('contactForm');
  if (!form) return;

  const nameEl = document.getElementById('cf-name');
  const emailEl = document.getElementById('cf-email');
  const msgEl = document.getElementById('cf-message');
  const errName = document.getElementById('err-name');
  const errEmail = document.getElementById('err-email');
  const errMsg = document.getElementById('err-message');
  const status = document.getElementById('contactStatus');
  const toast = document.getElementById('contactToast');
  const toastInner = toast && toast.querySelector('.toast-inner');
  const resetBtn = document.getElementById('contactReset');
  const downloadAll = document.getElementById('downloadAll');
  const scheduleCall = document.getElementById('scheduleCall');

  function showToast(msg, ok = true) {
    if (!toast) return;
    toastInner.textContent = msg;
    toast.classList.add('show');
    toast.removeAttribute('aria-hidden');
    toastInner.style.background = ok ? 'linear-gradient(90deg,var(--accent1),var(--accent2))' : '#ff6b6b';
    setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.setAttribute('aria-hidden', 'true'), 260); }, 3800);
  }

  function validate() {
    let ok = true;
    errName.textContent = errEmail.textContent = errMsg.textContent = '';
    if (!nameEl.value.trim()) { errName.textContent = 'Please enter your name.'; ok = false; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailEl.value.trim())) { errEmail.textContent = 'Enter a valid email.'; ok = false; }
    if (msgEl.value.trim().length < 6) { errMsg.textContent = 'Message is too short.'; ok = false; }
    return ok;
  }

  if (resetBtn) resetBtn.addEventListener('click', () => { form.reset(); errName.textContent = errEmail.textContent = errMsg.textContent = ''; status.textContent = ''; });

  if (downloadAll) downloadAll.addEventListener('click', () => { window.open('pdfs/chandre_resume.pdf', '_blank'); });
  if (scheduleCall) scheduleCall.addEventListener('click', () => { window.location.href = 'mailto:hello@example.com?subject=Schedule%20Call&body=Hi%2C%0AI would like to schedule a call.'; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.textContent = '';
    if (!validate()) { status.textContent = 'Please fix errors above.'; return; }
    const submitBtn = document.getElementById('cf-submit');
    submitBtn.disabled = true; submitBtn.textContent = 'Sending…';
    const fd = new FormData(form);

    if (FORMSPREE_ENDPOINT && FORMSPREE_ENDPOINT.trim()) {
      try {
        const res = await fetch(FORMSPREE_ENDPOINT, { method: 'POST', headers: { 'Accept': 'application/json' }, body: fd });
        const data = await res.json();
        if (res.ok) { showToast('Message sent — thank you!'); status.textContent = 'Message sent — thank you!'; form.reset(); } else { showToast('Failed to send — try mailto', false); status.textContent = data && data.error ? data.error : 'Failed to send.'; }
      } catch (err) { showToast('Network error — try mailto', false); status.textContent = 'Network error — try mailto.'; }
    } else {
      const name = encodeURIComponent(nameEl.value.trim());
      const email = encodeURIComponent(emailEl.value.trim());
      const msg = encodeURIComponent(msgEl.value.trim());
      window.location.href = `mailto:hello@example.com?subject=Contact%20from%20site&body=Name:%20${name}%0AEmail:%20${email}%0A%0A${msg}`;
      showToast('Opened mail client — please send the email', true);
      status.textContent = 'Opened mail client — please send the email.';
    }

    submitBtn.disabled = false; submitBtn.textContent = 'Send message';
  });
}

/* member.html renderer */
async function renderMemberFromQuery(){
  const container = $('#memberProfile');
  if(!container) return;
  container.innerHTML = '<div class="loading">Loading profile…</div>';
  await fetchMembers();
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || (MEMBERS[0] && MEMBERS[0].id);
  const member = MEMBERS.find(m=>m.id===id) || MEMBERS[0];
  if(!member){ container.innerHTML = '<p class="muted">Member not found.</p>'; return; }
  container.innerHTML = `
    <div class="profile-header"><img class="avatar-lg" src="${member.photo}" alt="${member.name}"><div><h1>${member.name}</h1><div class="muted">${member.role} • ${member.location}</div><p style="margin-top:8px">${member.summary||''}</p><div style="margin-top:8px"><strong>Email:</strong> <a href="mailto:${member.email}">${member.email}</a></div></div></div>
    <div class="two-col">
      <div>
        <h3>Experience</h3>
        ${(member.experience||[]).map(e=>`<div class="exp"><strong>${e.title}</strong><div class="muted">${e.company||''} • ${e.period||''}</div><p>${e.desc||''}</p></div>`).join('')}
      </div>
      <aside>
        <h3>Skills</h3>
        <p>${(member.skills||[]).join(' · ')}</p>
        <h3>Education</h3>
        <p>${member.education||''}</p>
        <div style="margin-top:12px"><a class="btn primary" href="${member.pdf}" download>Download PDF</a> <a class="btn ghost" href="#" onclick="window.print();return false;">Print</a></div>
      </aside>
    </div>
  `;
}

/* init wiring */
document.addEventListener('DOMContentLoaded', async () => {
  initTheme();

  // modal elements
  modal = $('#memberModal');
  modalClose = $('#modalClose');
  modalLeft = $('#modalLeft');
  modalRight = $('#modalRight');
  panel = document.querySelector('.modal-panel');
  pdfIFrame = document.getElementById('pdfIFrame');
  downloadBtn = $('#downloadPdfBtn');
  expandBtn = $('#expandPdfBtn');
  openNewTabBtn = $('#openNewTab');

  if(modalClose) modalClose.addEventListener('click', closeModal);
  if(modal) modal.addEventListener('click', e => { if(e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && modal && modal.getAttribute('aria-hidden') === 'false') closeModal(); });

  if(expandBtn && panel){
    expandBtn.addEventListener('click', ()=>{
      const isExpanded = panel.classList.toggle('expanded');
      expandBtn.dataset.expanded = isExpanded ? 'true' : 'false';
      expandBtn.textContent = isExpanded ? 'Collapse PDF' : 'Expand PDF';
      modalClose.focus();
    });
  }

  await renderTeamGrid();
  initContactModule();
  // render member.html if present
  if($('#memberProfile')) renderMemberFromQuery();
});
