#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, '_site');
const CONTENT = path.join(ROOT, 'content');
const TEMPLATES = path.join(ROOT, 'templates');
const DATA = path.join(ROOT, 'data');

// --- Helpers ---
function read(filePath) {
  return fs.readFileSync(filePath, 'utf-8');
}

function readJSON(filePath) {
  return JSON.parse(read(filePath));
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirSync(src, dest, exclude) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude && exclude.includes(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath, exclude);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// --- Load partials ---
const topbar = read(path.join(TEMPLATES, 'partials', 'topbar.html'));
const footer = read(path.join(TEMPLATES, 'partials', 'footer.html'));

function injectPartials(html) {
  return html
    .replace('{{topbar}}', topbar)
    .replace('{{footer}}', footer);
}

function renderMarkdown(mdContent) {
  return marked.parse(mdContent);
}

// External sources should open without replacing the PPBS page. Apply this at
// build time so the behavior does not depend on JavaScript or browser caching.
function decorateExternalLinks(html) {
  return html.replace(/<a\b[^>]*\bhref\s*=\s*(["'])(https?:\/\/[^"']+)\1[^>]*>/gi, (tag, quote, href) => {
    let destination;
    try {
      destination = new URL(href);
    } catch {
      return tag;
    }

    if (destination.hostname === 'ppbs.science' || destination.hostname.endsWith('.ppbs.science')) {
      return tag;
    }

    let updated = tag;
    if (/\btarget\s*=\s*(["'])[^"']*\1/i.test(updated)) {
      updated = updated.replace(/\btarget\s*=\s*(["'])[^"']*\1/i, 'target="_blank"');
    } else {
      updated = updated.replace(/>$/, ' target="_blank">');
    }

    const relMatch = updated.match(/\brel\s*=\s*(["'])([^"']*)\1/i);
    const relTokens = new Set(relMatch ? relMatch[2].split(/\s+/).filter(Boolean) : []);
    relTokens.add('noopener');
    relTokens.add('noreferrer');
    const relValue = [...relTokens].join(' ');
    if (relMatch) {
      updated = updated.replace(/\brel\s*=\s*(["'])[^"']*\1/i, `rel="${relValue}"`);
    } else {
      updated = updated.replace(/>$/, ` rel="${relValue}">`);
    }
    return updated;
  });
}

// --- Page configs ---
const pages = [
  {
    id: 'motivation',
    template: 'inner.html',
    content: 'motivation.md',
    vars: {
      title: 'Motivation',
      page: 'motivation',
      label: 'Foundation',
      heading: 'What is <span>PPBS</span>?',
      section_label: 'Motivation'
    }
  },
  {
    id: 'publications',
    template: 'inner.html',
    content: 'publications.md',
    vars: {
      title: 'Publications',
      page: 'publications',
      label: 'Research',
      heading: '<span>Published</span> Research',
      section_label: 'Publications'
    }
  },
  {
    id: 'methodology',
    template: 'methodology.html',
    content: 'methodology.md',
    vars: {}
  },
  {
    id: 'constructs',
    template: 'constructs.html',
    content: 'constructs.md',
    vars: {}
  },
  {
    id: 'reports',
    template: 'reports.html',
    content: 'reports.md',
    vars: {}
  },
  {
    id: 'investigators',
    template: 'investigators.html',
    content: 'investigators.md',
    vars: {}
  },
  {
    id: 'contributions',
    template: 'contributions.html',
    content: 'contributions.md',
    vars: {}
  },
  {
    id: 'mentorship',
    template: 'mentorship.html',
    content: 'mentored-research-programme.md',
    vars: {}
  },
  {
    id: 'faq',
    template: 'faq.html',
    content: 'faq.md',
    vars: {}
  },
  {
    id: 'get-involved',
    template: 'get-involved.html',
    content: 'get-involved.md',
    vars: {}
  }
];

// --- Build Homepage ---
function buildHomepage() {
  console.log('  Building index.html');
  let template = read(path.join(TEMPLATES, 'index.html'));
  template = injectPartials(template);

  const stats = readJSON(path.join(DATA, 'stats.json'));
  template = template
    .replace('{{stat_interviews}}', stats.interviews)
    .replace('{{stat_constructs}}', stats.constructs)
    .replace('{{stat_datasets}}', stats.datasets)
    .replace('{{stat_cycles}}', stats.cycles)
    .replace('{{stat_designs}}', stats.designs);

  const mdFile = path.join(CONTENT, 'index.md');
  if (fs.existsSync(mdFile)) {
    const content = renderMarkdown(read(mdFile));
    template = template.replace('{{content}}', content);
  }

  fs.writeFileSync(path.join(SITE, 'index.html'), decorateExternalLinks(template));
}

// --- Build report cards by scanning _site/reports/ subdirectories ---
function titleFromFilename(filename) {
  return filename
    .replace('.html', '')
    .replace(/_comparison$/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function buildReportCards() {
  const reportsDir = path.join(SITE, 'reports');
  if (!fs.existsSync(reportsDir)) return '';

  const groups = [
    { dir: '2016', label: 'PPBS 2016' },
    { dir: '2018', label: 'PPBS 2018' },
    { dir: '2020', label: 'PPBS 2020' },
    { dir: 'comparison', label: 'Multi-Year Comparisons' }
  ];

  let html = '';

  for (const group of groups) {
    const groupDir = path.join(reportsDir, group.dir);
    if (!fs.existsSync(groupDir)) continue;

    const files = fs.readdirSync(groupDir)
      .filter(f => f.endsWith('.html'))
      .sort();

    if (files.length === 0) continue;

    html += `<details class="report-group">\n`;
    html += `  <summary><h2>${group.label}</h2></summary>\n`;
    html += `    <div class="card-grid">\n`;

    for (const file of files) {
      const title = titleFromFilename(file);
      const href = `reports/${group.dir}/${file}`;
      html += `      <a class="card" href="${href}">
        <h3>${title}</h3>
      </a>\n`;
    }

    html += `    </div>\n`;
    html += `</details>\n`;
  }

  return html;
}

// --- Social media icon SVGs ---
const socialIcons = {
  linkedin: '<svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>',
  scholar: '<i class="ai ai-google-scholar" aria-hidden="true"></i>',
  website: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  twitter: '<svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>',
  email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  orcid: '<i class="ai ai-orcid" aria-hidden="true"></i>',
  researchgate: '<i class="ai ai-researchgate" aria-hidden="true"></i>',
  academia: '<i class="ai ai-academia" aria-hidden="true"></i>',
  osf: '<i class="ai ai-osf" aria-hidden="true"></i>',
  cv: '<i class="ai ai-cv" aria-hidden="true"></i>',
  scopus: '<i class="ai ai-scopus" aria-hidden="true"></i>'
};

const socialLabels = {
  linkedin: 'LinkedIn',
  scholar: 'Google Scholar',
  website: 'Website',
  twitter: 'X / Twitter',
  email: 'Email',
  orcid: 'ORCID',
  researchgate: 'ResearchGate',
  academia: 'Academia.edu',
  osf: 'OSF',
  cv: 'Curriculum vitae',
  scopus: 'Scopus'
};

// Initials derived from a name, e.g. "Manos Tsakiris" -> "MT".
function initialsFromName(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function escapeHTML(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function contributionToken(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function contributionOption(value) {
  return `<option value="${contributionToken(value)}">${escapeHTML(value)}</option>`;
}

function safeExternalUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function buildContributionRegister() {
  const file = path.join(DATA, 'contributions.json');
  if (!fs.existsSync(file)) return { records: '', updated: 'Public register snapshot date unavailable.', areas: '<option value="">All</option>', countries: '<option value="">All</option>', languages: '<option value="">All</option>', roles: '<option value="">All</option>' };

  const source = readJSON(file);
  const records = Array.isArray(source.records) ? source.records : [];
  const generatedAt = new Date(source.generated_at);
  const updated = Number.isNaN(generatedAt.getTime())
    ? 'Public register snapshot date unavailable.'
    : `Public register snapshot: ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(generatedAt)}.`;
  const byProject = new Map();

  for (const record of records) {
    const key = contributionToken(record.project_name);
    if (!byProject.has(key)) {
      byProject.set(key, {
        project_name: record.project_name,
        project_url: record.project_url,
        funding_statement: record.funding_statement,
        verification_status: record.verification_status,
        entries: []
      });
    }
    byProject.get(key).entries.push(record);
  }

  const projects = [...byProject.values()].sort((a, b) => a.project_name.localeCompare(b.project_name));
  const allAreas = [...new Set(records.map((r) => r.contribution_area).filter(Boolean))].sort();
  const allCountries = [...new Set(records.map((r) => r.country).filter(Boolean))].sort();
  const allLanguages = [...new Set(records.map((r) => r.language).filter(Boolean))].sort();
  const allRoles = [...new Set(records.flatMap((r) => r.roles || []))].sort();

  const cards = projects.map((project) => {
    const areas = [...new Set(project.entries.map((r) => r.contribution_area).filter(Boolean))];
    const countries = [...new Set(project.entries.map((r) => r.country).filter(Boolean))];
    const languages = [...new Set(project.entries.map((r) => r.language).filter(Boolean))];
    const roles = [...new Set(project.entries.flatMap((r) => r.roles || []))];
    const projectUrl = safeExternalUrl(project.project_url);
    const projectName = projectUrl
      ? `<a href="${escapeHTML(projectUrl)}" target="_blank" rel="noopener">${escapeHTML(project.project_name)}</a>`
      : escapeHTML(project.project_name);
    const funding = project.funding_statement ? `<p class="contribution-funding"><strong>Funding and resources:</strong> ${escapeHTML(project.funding_statement)}</p>` : '';
    const verification = project.verification_status ? `<p class="contribution-verification"><strong>Evidence status:</strong> ${escapeHTML(project.verification_status)}</p>` : '';
    const entries = project.entries.sort((a, b) => {
      const aIsPI = a.full_name === 'Flavio Azevedo';
      const bIsPI = b.full_name === 'Flavio Azevedo';
      return Number(aIsPI) - Number(bIsPI) || a.full_name.localeCompare(b.full_name);
    }).map((entry) => {
      const name = entry.orcid
        ? `<a href="https://orcid.org/${encodeURIComponent(entry.orcid)}" target="_blank" rel="noopener">${escapeHTML(entry.full_name)}</a>`
        : escapeHTML(entry.full_name);
      const context = [entry.contribution_area, entry.country, entry.language, entry.translation_stage].filter(Boolean).map(escapeHTML).join(' · ');
      const badges = (entry.roles || []).map((role) => `<span>${escapeHTML(role)}</span>`).join('');
      const affiliation = entry.affiliation ? `<small>${escapeHTML(entry.affiliation)}</small>` : '';
      return `<li><div><strong>${name}</strong>${affiliation}${context ? `<small>${context}</small>` : ''}</div><div class="contribution-role-badges">${badges}</div></li>`;
    }).join('');
    return `<article class="contribution-card" data-areas="${areas.map(contributionToken).join('|')}" data-countries="${countries.map(contributionToken).join('|')}" data-languages="${languages.map(contributionToken).join('|')}" data-roles="${roles.map(contributionToken).join('|')}">
      <header><h2>${projectName}</h2>${funding}${verification}</header>
      <ul>${entries}</ul>
    </article>`;
  }).join('\n');

  return {
    records: cards,
    updated,
    areas: `<option value="">All contribution areas</option>${allAreas.map(contributionOption).join('')}`,
    countries: `<option value="">All countries and contexts</option>${allCountries.map(contributionOption).join('')}`,
    languages: `<option value="">All languages</option>${allLanguages.map(contributionOption).join('')}`,
    roles: `<option value="">All roles</option>${allRoles.map(contributionOption).join('')}`
  };
}

// Render a member's portrait: the photo if its file exists on disk, otherwise
// a tasteful initials avatar so missing/empty images don't show a broken icon.
function memberPortrait(m) {
  if (m.photo && fs.existsSync(path.join(ROOT, m.photo))) {
    return `<img src="${m.photo}" alt="${m.name}">`;
  }
  return `<div class="avatar-placeholder" aria-label="${m.name}">${initialsFromName(m.name)}</div>`;
}

// --- Build team cards from JSON ---
function buildTeamCards() {
  const dataFile = path.join(DATA, 'investigators.json');
  if (!fs.existsSync(dataFile)) return '';

  const team = readJSON(dataFile);

  // Group order, explanatory copy, and color hooks for the investigators page.
  const groupMeta = {
    'Researchers': {
      slug: 'researchers',
      description: 'The core PPBS team. These researchers guide the program\'s day-to-day work—from study planning and coordination to data stewardship, analysis, documentation, and the collaborations that keep the project moving.'
    },
    'Collaborators': {
      slug: 'collaborators',
      description: 'Close research partners who have helped shape PPBS studies, methods, and publications through sustained intellectual and practical collaboration.'
    },
    'Past Researchers': {
      slug: 'past-researchers',
      description: 'Former core-team members whose ideas, care, and hard work helped build PPBS. Although they are no longer involved in its day-to-day work, their contributions remain part of the project, and we are deeply grateful to them.'
    },
    'Funders': {
      slug: 'funders',
      description: 'Colleagues who have helped secure or provide funding, resources, institutional support, and partnerships that make PPBS possible and extend its data infrastructure and international reach.'
    },
    'Mentors': {
      slug: 'mentors',
      description: 'Senior colleagues who offer guidance, methodological advice, and career support—especially to early-career researchers developing projects with PPBS data.'
    }
  };
  const groupOrder = Object.keys(groupMeta);

  // Group members
  const groups = {};
  for (const m of team) {
    const g = m.group || 'Other';
    if (!groups[g]) groups[g] = [];
    groups[g].push(m);
  }

  // Honour an explicit display order, then fall back to the legacy rules.
  for (const g of Object.keys(groups)) {
    groups[g].sort((a, b) => {
      const aOrder = Number.isFinite(a.sort_order) ? a.sort_order : Number.MAX_SAFE_INTEGER;
      const bOrder = Number.isFinite(b.sort_order) ? b.sort_order : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      if (a.sort_last && !b.sort_last) return 1;
      if (!a.sort_last && b.sort_last) return -1;
      return a.name.localeCompare(b.name);
    });
  }

  let html = '';
  for (const groupName of groupOrder) {
    const members = groups[groupName] || [];
    const meta = groupMeta[groupName];

    html += `<section class="team-group team-group--${meta.slug}">\n`;
    html += `  <div class="team-group-intro">\n`;
    html += `    <h2 class="team-group-heading">${groupName}</h2>\n`;
    html += `    <p class="team-group-description">${meta.description}</p>\n`;
    html += `  </div>\n`;

    if (members.length > 0) {
      html += `  <div class="team-grid">\n`;

      for (const m of members) {
        const img = memberPortrait(m);
        const aff = m.affiliation ? `<div class="affiliation">${m.affiliation}</div>` : '';
        const position = m.position ? `<div class="team-position">${m.position}</div>` : '';
        const isPI = m.role === 'Principal Investigator';
        const memberClass = `team-member${isPI ? ' team-member--pi' : ''}`;
        const role = m.role ? `<div class="team-role">${m.role}</div>` : '';
        const bio = m.bio
          ? `<details class="team-bio"><summary aria-label="Read biography for ${m.name}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7h.01"/></svg><span>Bio</span></summary><p>${m.bio}</p></details>`
          : '';

        const linkItems = [m.contact, m.profile, ...(Array.isArray(m.links) ? m.links : [])]
          .filter(Boolean)
          .filter((item, index, items) => items.findIndex(candidate => candidate.url === item.url) === index);
        let links = '';
        if (linkItems.length > 0) {
          links = '<div class="social-links">';
          for (const item of linkItems) {
            const icon = socialIcons[item.icon] || socialIcons.website;
            const label = item.label || socialLabels[item.icon] || 'Profile';
            const externalAttrs = item.icon === 'email' ? '' : ' target="_blank" rel="noopener"';
            links += `<a href="${item.url}"${externalAttrs} title="${label}" aria-label="${label} ${m.name}" class="social-icon">${icon}</a>`;
          }
          links += '</div>';
        }

        html += `      <div class="${memberClass}">
        ${img}
        <h3>${m.name}</h3>
        ${position}${position && role ? '\n        ' : ''}${role}${(position || role) && aff ? '\n        ' : ''}${aff}
        ${links}
        ${bio}
      </div>\n`;
      }

      html += `  </div>\n`;
    }

    html += `</section>\n`;
  }

  return html;
}

// --- Build construct rows from JSON ---
function waveToYear(wave) {
  if (wave.startsWith('2018')) return '2018';
  return wave; // "2016", "2020"
}

function buildConstructRows() {
  const dataFile = path.join(DATA, 'constructs.json');
  if (!fs.existsSync(dataFile)) return '';

  const reportsDir = path.join(SITE, 'reports');
  const constructs = readJSON(dataFile);
  return constructs.map(c => {
    // Survey-wave badges indicate coverage only (no longer double as report links).
    const waves = (c.waves || [])
      .map(w => `<span class="wave-badge">${w}</span>`)
      .join('');

    // Reports column: an explicit link per year a report exists, plus the
    // multi-year comparison. This surfaces the per-wave reports that were
    // previously hidden behind a subtle underline on the wave badges.
    const reportLinks = [];
    if (c.report_base) {
      const years = [...new Set((c.waves || []).map(waveToYear))];
      for (const year of years) {
        const reportFile = path.join(reportsDir, year, `${c.report_base}.html`);
        if (fs.existsSync(reportFile)) {
          reportLinks.push(
            `<a href="reports/${year}/${c.report_base}.html" class="report-link">${year}</a>`
          );
        }
      }
      const compFile = path.join(reportsDir, 'comparison', `${c.report_base}_comparison.html`);
      if (fs.existsSync(compFile)) {
        reportLinks.push(
          `<a href="reports/comparison/${c.report_base}_comparison.html" class="report-link report-link-multi">Multi-year</a>`
        );
      }
    }
    const report = reportLinks.length
      ? `<div class="report-links">${reportLinks.join('')}</div>`
      : '<span class="report-none">—</span>';

    return `<tr data-category="${c.category || ''}">
      <td>${c.name}</td>
      <td>${c.category || ''}</td>
      <td><div class="wave-badges">${waves}</div></td>
      <td>${report}</td>
    </tr>`;
  }).join('\n        ');
}

// --- Build survey cards from JSON ---
function buildSurveyCards() {
  const dataFile = path.join(DATA, 'surveys.json');
  if (!fs.existsSync(dataFile)) return '';

  const surveys = readJSON(dataFile);
  let html = '<div class="card-grid">\n';

  for (const s of surveys) {
    const reportExists = fs.existsSync(path.join(SITE, s.report));
    const tag = reportExists ? 'a' : 'div';
    const href = reportExists ? ` href="${s.report}"` : '';
    html += `      <${tag} class="card"${href}>
        <div class="card-category">${s.category}</div>
        <h3>${s.title}</h3>
        <div class="card-desc">${s.description}</div>
      </${tag}>\n`;
  }

  html += '    </div>';
  return html;
}

// --- Build inner pages ---
function buildPage(page) {
  console.log(`  Building ${page.id}.html`);
  let template = read(path.join(TEMPLATES, page.template));
  template = injectPartials(template);

  // Inject content
  const mdFile = path.join(CONTENT, page.content);
  if (fs.existsSync(mdFile)) {
    const content = renderMarkdown(read(mdFile));
    template = template.replace('{{content}}', content);
  } else {
    template = template.replace('{{content}}', '');
  }

  // Inject variables
  for (const [key, value] of Object.entries(page.vars)) {
    template = template.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
  }

  // Handle conditional blocks {{#key}}...{{/key}}
  template = template.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (match, key, block) => {
    return page.vars[key] ? block : '';
  });

  // Inject data-driven content
  if (page.id === 'reports') {
    template = template.replace('{{report_cards}}', buildReportCards());
  }
  if (page.id === 'investigators') {
    template = template.replace('{{team_cards}}', buildTeamCards());
  }
  if (page.id === 'contributions') {
    const contributions = buildContributionRegister();
    template = template
      .replace('{{contribution_records}}', contributions.records)
      .replace('{{contribution_updated}}', contributions.updated)
      .replace('{{area_options}}', contributions.areas)
      .replace('{{country_options}}', contributions.countries)
      .replace('{{language_options}}', contributions.languages)
      .replace('{{role_options}}', contributions.roles);
  }
  if (page.id === 'constructs') {
    template = template.replace('{{construct_rows}}', buildConstructRows());
  }
  if (page.id === 'methodology') {
    template = template.replace('{{survey_cards}}', buildSurveyCards());
  }

  // Clean up any remaining template tags
  template = template.replace(/\{\{[^}]+\}\}/g, '');

  fs.writeFileSync(path.join(SITE, `${page.id}.html`), decorateExternalLinks(template));
}

// --- Strip any existing site chrome from a report page ---------------------
// Reports authored in ../params-ppbs ship with their own L6 topbar/footer
// (baked in by Quarto via include-before/after-body); pages we built in a
// previous run carry our injected `.l6-shell-*` chrome. We remove whichever is
// present so a single canonical shell can be (re)injected — this keeps the
// website repo the one source of truth and makes the build idempotent.

// Remove every balanced <div class="...name..."> ... </div> block, counting
// nested <div>s so inner wrappers (e.g. .l6-mark, .f-body) don't end it early.
function stripDivBlock(html, name) {
  const openTag = new RegExp(`<div[^>]*class="[^"]*\\b${name}\\b[^"]*"[^>]*>`);
  let out = html;
  let m;
  while ((m = openTag.exec(out)) !== null) {
    const start = m.index;
    const tagRe = /<div\b[^>]*>|<\/div>/g;
    tagRe.lastIndex = start + m[0].length;
    let depth = 1;
    let end = out.length;
    let t;
    while ((t = tagRe.exec(out)) !== null) {
      depth += t[0][1] === '/' ? -1 : 1;
      if (depth === 0) { end = tagRe.lastIndex; break; }
    }
    out = out.slice(0, start) + out.slice(end);
  }
  return out;
}

// Remove <style>/<script> blocks whose body contains a marker substring.
function stripTagBlockByContent(html, tag, marker) {
  const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, 'g');
  return html.replace(re, full => (full.includes(marker) ? '' : full));
}

function stripExistingShell(html) {
  let h = html;
  // Chrome containers — native Quarto (l6-*) and our prior injection (l6-shell-*).
  h = stripDivBlock(h, 'l6-topbar');
  h = stripDivBlock(h, 'l6-footer');
  h = stripDivBlock(h, 'l6-shell-topbar');
  h = stripDivBlock(h, 'l6-shell-footer');
  // Inline styles: native l6-head block (defines .l6-topbar) and our shellStyle.
  h = stripTagBlockByContent(h, 'style', '.l6-topbar');
  h = stripTagBlockByContent(h, 'style', '.l6-shell-topbar');
  // The repositioning script shipped in params' l6-footer.html.
  h = stripTagBlockByContent(h, 'script', "querySelector('.l6-topbar')");
  // Our injected favicon, stylesheet link and nav.js (re-added on injection).
  h = h.replace(/[ \t]*<link[^>]*href="[^"]*img\/favicon\.png"[^>]*>\n?/g, '');
  h = h.replace(/[ \t]*<link[^>]*href="[^"]*css\/l6\.css"[^>]*>\n?/g, '');
  h = h.replace(/[ \t]*<script[^>]*src="[^"]*js\/nav\.js"[^>]*>\s*<\/script>\n?/g, '');
  // Orphaned comment markers left behind by the include files.
  h = h.replace(/<!--\s*L6 Website Navigation\s*-->\n?/g, '');
  h = h.replace(/<!--\s*L6 Website Footer\s*-->\n?/g, '');
  h = h.replace(/<!--\s*L6 Swiss[^>]*-->\n?/g, '');
  // Collapse the blank lines left at the injection anchors so a re-strip of an
  // already-injected page reproduces the original — i.e. the build is idempotent.
  h = h.replace(/(<body[^>]*>)\n+/g, '$1\n');
  h = h.replace(/\n+(<\/body>)/g, '\n$1');
  h = h.replace(/\n+(<\/head>)/g, '\n$1');
  return h;
}

// --- Inject L6 shell into existing HTML pages (methods, reports) ---
function injectShellIntoSubdir(subdir, activePage) {
  const dir = path.join(SITE, subdir);
  if (!fs.existsSync(dir)) return;

  function processDir(currentDir, depth) {
    const relPrefix = '../'.repeat(depth);

    let subdirTopbar = topbar
      .replace(/href="(?!http)(?!#)([^"]+)"/g, `href="${relPrefix}$1"`);
    if (activePage) {
      subdirTopbar = subdirTopbar.replace(
        `data-page="${activePage}"`,
        `data-page="${activePage}" class="active"`
      );
    }

    const shellCss = `<link rel="icon" type="image/png" href="${relPrefix}img/favicon.png"><link rel="stylesheet" href="${relPrefix}css/l6.css">`;
    const shellJs = `<script src="${relPrefix}js/nav.js"></script>`;
    const shellStyle = `
<style>
  .l6-shell-topbar { margin-bottom: 0; }
  .l6-shell-footer { margin-top: 40px; }
  body { background: var(--paper, #f2f0ec); }
  .l6-shell-topbar .topbar .mark { background: transparent; color: inherit; }
</style>`;

    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        // Skip asset/snippet directories that aren't standalone pages
        if (['assets', 'items'].includes(entry.name) || entry.name.endsWith('_files')) continue;
        processDir(path.join(currentDir, entry.name), depth + 1);
        continue;
      }
      if (!entry.name.endsWith('.html')) continue;

      const filePath = path.join(currentDir, entry.name);
      let html = read(filePath);

      // Remove any existing chrome (native Quarto L6 or a prior injection) so
      // the canonical shell below is the only header/footer that ships.
      html = stripExistingShell(html);

      // Inject CSS into <head>
      html = html.replace('</head>', `${shellCss}${shellStyle}\n</head>`);

      // Inject topbar after <body...>
      html = html.replace(/(<body[^>]*>)/, `$1\n<div class="l6-shell-topbar">${subdirTopbar}</div>`);

      // Inject footer + JS before the FINAL </body>. Self-contained pages can
      // embed </body> inside <script> string literals (e.g. leaflet's print
      // plugin), so target the last occurrence, not the first.
      const bodyClose = html.lastIndexOf('</body>');
      if (bodyClose !== -1) {
        html = html.slice(0, bodyClose)
          + `<div class="l6-shell-footer">${footer}</div>\n${shellJs}\n`
          + html.slice(bodyClose);
      }

      const relPath = path.relative(path.join(SITE), filePath);
      fs.writeFileSync(filePath, decorateExternalLinks(html));
      console.log(`  Normalized L6 shell in ${relPath}`);
    }
  }

  processDir(dir, 1);
}

// Report item fragments are embedded by standalone reports and therefore do
// not receive the full site shell. They still belong to the published site,
// so apply the external-link policy recursively to every HTML fragment.
function decorateLinksInSubdir(subdir) {
  const dir = path.join(SITE, subdir);
  if (!fs.existsSync(dir)) return;

  function processDir(currentDir) {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const filePath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        processDir(filePath);
      } else if (entry.name.endsWith('.html')) {
        fs.writeFileSync(filePath, decorateExternalLinks(read(filePath)));
      }
    }
  }

  processDir(dir);
}

// --- Main build ---
function build() {
  console.log('Building PPBS site...');

  // Ensure _site directory
  ensureDir(SITE);

  // Copy static assets
  console.log('  Copying static assets...');
  copyDirSync(path.join(ROOT, 'css'), path.join(SITE, 'css'));
  copyDirSync(path.join(ROOT, 'js'), path.join(SITE, 'js'), [
    'build.js', 'sync-contributions.js', 'test-contributions.js', 'validate.js'
  ]);
  for (const serverOnlyScript of ['sync-contributions.js', 'test-contributions.js', 'validate.js']) {
    const staleCopy = path.join(SITE, 'js', serverOnlyScript);
    if (fs.existsSync(staleCopy)) fs.unlinkSync(staleCopy);
  }
  if (fs.existsSync(path.join(ROOT, 'img'))) {
    copyDirSync(path.join(ROOT, 'img'), path.join(SITE, 'img'));
  }

  // Copy images from Website root
  for (const img of ['logo_sm.png', 'banner_sm.png', 'ppbs_banner.png', 'ppbs_head_logo.png']) {
    const src = path.join(ROOT, img);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(SITE, 'img', img));
    }
  }

  // Remove old Quarto-generated files that are being replaced
  const oldFiles = ['contact.html', 'published_research.html', 'robots.txt', 'sitemap.xml'];
  for (const f of oldFiles) {
    const p = path.join(SITE, f);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log(`  Removed old ${f}`);
    }
  }

  // Build homepage
  buildHomepage();

  // Build inner pages
  for (const page of pages) {
    buildPage(page);
  }

  // Note: _site/reports/ and _site/methods/ are preserved (not deleted)
  console.log('  Preserving existing reports/ and methods/ directories');

  // Inject L6 shell into methods and reports pages
  injectShellIntoSubdir('methods', 'methodology');
  injectShellIntoSubdir('reports', 'reports');
  decorateLinksInSubdir('methods');
  decorateLinksInSubdir('reports');

  console.log('Done! Output in _site/');
}

build();
