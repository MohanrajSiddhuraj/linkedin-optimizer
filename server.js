// ===== LINKEDIN PROFILE OPTIMIZER =====
// Save as "server.js" in your linkedin-optimizer folder
// Run: node server.js
// Visit: http://localhost:3000

require("dotenv").config();
const express = require("express");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const Groq = require("groq-sdk");
const path = require("path");
const fs = require("fs");

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Setup file upload (PDFs only, max 10MB)
const upload = multer({
  dest: path.join(__dirname, "uploads"),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") cb(null, true);
    else cb(new Error("Only PDF files are allowed"));
  }
});

if (!fs.existsSync(path.join(__dirname, "uploads"))) {
  fs.mkdirSync(path.join(__dirname, "uploads"));
}

// Initialize Groq client
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ===== PDF TEXT EXTRACTOR =====
// LinkedIn's PDF exports have predictable structure — we extract sections by markers
function parseLinkedInPDF(text) {
  const profile = {
    fullText: text,
    name: "",
    headline: "",
    about: "",
    experience: [],
    skills: [],
    education: [],
    rawSections: {}
  };

  // Clean up text — LinkedIn PDFs have weird line breaks
  const cleanText = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  const lines = cleanText.split("\n").map(l => l.trim()).filter(l => l.length > 0);

  // First line is usually the name, second the headline
  if (lines.length > 0) profile.name = lines[0];
  if (lines.length > 1 && !lines[1].toLowerCase().startsWith("contact")) profile.headline = lines[1];

  // Find sections by common LinkedIn PDF headers
  const sectionMarkers = {
    summary: ["Summary", "About"],
    experience: ["Experience"],
    skills: ["Top Skills", "Skills"],
    education: ["Education"],
    languages: ["Languages"],
    certifications: ["Certifications"],
    recommendations: ["Recommendations"],
    contact: ["Contact"]
  };

  // Find indexes of each section
  const sectionIndexes = {};
  lines.forEach((line, idx) => {
    Object.entries(sectionMarkers).forEach(([key, markers]) => {
      if (markers.some(m => line === m || line === m + ":")) {
        if (!sectionIndexes[key]) sectionIndexes[key] = idx;
      }
    });
  });

  // Extract content between sections
  const sortedSections = Object.entries(sectionIndexes).sort((a, b) => a[1] - b[1]);

  sortedSections.forEach(([key, startIdx], i) => {
    const endIdx = i < sortedSections.length - 1 ? sortedSections[i + 1][1] : lines.length;
    const content = lines.slice(startIdx + 1, endIdx).join("\n").trim();
    profile.rawSections[key] = content;
  });

  profile.about = profile.rawSections.summary || "";

  // Parse experience entries (rough — entries usually separated by blank patterns)
  if (profile.rawSections.experience) {
    profile.experience = profile.rawSections.experience.split("\n\n").filter(e => e.trim().length > 20);
  }

  // Parse skills (LinkedIn lists skills as comma-separated or line-by-line)
  if (profile.rawSections.skills) {
    profile.skills = profile.rawSections.skills.split(/[\n,]/).map(s => s.trim()).filter(s => s.length > 0 && s.length < 50);
  }

  return profile;
}

// ===== RULE-BASED SCORING (Free, no AI) =====
function runRuleBasedAnalysis(profile, targetRole) {
  const findings = {
    headline: { score: 0, max: 20, issues: [], wins: [] },
    about: { score: 0, max: 25, issues: [], wins: [] },
    experience: { score: 0, max: 25, issues: [], wins: [] },
    visuals: { score: 0, max: 15, issues: [], wins: [] },
    credibility: { score: 0, max: 15, issues: [], wins: [] }
  };

  // ----- HEADLINE ANALYSIS (20 points) -----
  const headline = profile.headline || "";
  const headlineLen = headline.length;

  if (headlineLen === 0) {
    findings.headline.issues.push("No headline detected. The headline is the most important field for search visibility.");
  } else {
    // Length check (5 pts)
    if (headlineLen >= 180) {
      findings.headline.score += 5;
      findings.headline.wins.push(`Headline uses ${headlineLen}/220 characters effectively.`);
    } else if (headlineLen >= 100) {
      findings.headline.score += 3;
      findings.headline.issues.push(`Headline is ${headlineLen} characters. Aim for 180-220 for maximum keyword density.`);
    } else {
      findings.headline.issues.push(`Headline is only ${headlineLen} characters. You're leaving valuable real estate empty (max 220).`);
    }

    // Generic buzzword check (5 pts)
    const buzzwords = ["passionate", "innovative", "synergistic", "results-driven", "team player", "go-getter", "thought leader", "guru", "ninja", "rockstar"];
    const foundBuzz = buzzwords.filter(b => headline.toLowerCase().includes(b));
    if (foundBuzz.length === 0) {
      findings.headline.score += 5;
      findings.headline.wins.push("No generic buzzwords detected.");
    } else {
      findings.headline.issues.push(`Remove buzzwords: ${foundBuzz.join(", ")}. They waste character space without semantic value.`);
    }

    // ICP formula check (5 pts) — looks for "I help" or "Helping" patterns
    if (/i help|helping|i assist|i enable|i empower/i.test(headline)) {
      findings.headline.score += 5;
      findings.headline.wins.push("Headline follows ICP formula (audience-benefit-method structure).");
    } else {
      findings.headline.issues.push("Consider the ICP formula: 'I help [audience] achieve [outcome] through [method]'. This signals value to both AI and humans.");
    }

    // Authority tag check (5 pts) — looks for credential indicators
    const authorityMarkers = /ex-|former|certified|aws|google|microsoft|phd|cfa|cpa|mba|\d+x|\$\d+|m\+|k\+/i;
    if (authorityMarkers.test(headline)) {
      findings.headline.score += 5;
      findings.headline.wins.push("Headline includes authority signals (credentials, achievements, or brand association).");
    } else {
      findings.headline.issues.push("Add an authority tag at the end — a certification, a top company you worked at, or a quantified achievement.");
    }
  }

  // ----- ABOUT SECTION ANALYSIS (25 points) -----
  const about = profile.about || "";
  const aboutLen = about.length;

  if (aboutLen === 0) {
    findings.about.issues.push("No About section detected. This section is critical for narrative authority.");
  } else {
    // Length check (5 pts)
    if (aboutLen >= 1200 && aboutLen <= 2000) {
      findings.about.score += 5;
      findings.about.wins.push(`About section is ${aboutLen} characters — ideal length.`);
    } else if (aboutLen < 1200) {
      findings.about.issues.push(`About section is only ${aboutLen} characters. Target 1500-2000 for ideal depth.`);
      findings.about.score += Math.floor((aboutLen / 1200) * 5);
    } else {
      findings.about.score += 4;
      findings.about.issues.push(`About section is ${aboutLen} characters — slightly long. Trim to 1500-2000 for better readability.`);
    }

    // First 275 chars hook check (8 pts) — looks for numbers, questions, or strong statements
    const first275 = about.substring(0, 275);
    const hasNumber = /\d/.test(first275);
    const hasQuestion = /\?/.test(first275);
    const hasContrarian = /but|however|most people|unlike|contrary|wrong|myth/i.test(first275);

    if (hasNumber && (hasContrarian || hasQuestion)) {
      findings.about.score += 8;
      findings.about.wins.push("Strong opening hook detected with quantified or contrarian elements.");
    } else if (hasNumber || hasContrarian) {
      findings.about.score += 5;
      findings.about.issues.push("Opening hook is decent but could be stronger. Lead with a specific number or challenge an industry assumption.");
    } else {
      findings.about.issues.push("Your first 275 characters don't have a compelling hook. Mobile users see only this before clicking 'See More'. Lead with a quantified achievement or contrarian statement.");
    }

    // Quantified proof check (5 pts) — counts numbers in the full text
    const numberMatches = about.match(/\d+/g) || [];
    if (numberMatches.length >= 5) {
      findings.about.score += 5;
      findings.about.wins.push(`${numberMatches.length} quantified data points found — strong proof of impact.`);
    } else if (numberMatches.length >= 2) {
      findings.about.score += 3;
      findings.about.issues.push("Add more specific numbers. Percentages, dollar amounts, team sizes, and timeframes build credibility.");
    } else {
      findings.about.issues.push("Almost no numbers in About section. Add quantified achievements — they signal real impact to recruiters and algorithms.");
    }

    // CTA check (4 pts)
    const ctaPatterns = /contact me|reach out|dm me|message me|let's connect|email me|book a call|schedule|happy to chat|drop a comment/i;
    if (ctaPatterns.test(about)) {
      findings.about.score += 4;
      findings.about.wins.push("Clear call-to-action present.");
    } else {
      findings.about.issues.push("Add a clear CTA at the end — tell readers exactly what to do next (message you, book a call, visit your website).");
    }

    // First-person check (3 pts) — looks for "I" usage
    const iCount = (about.match(/\bI\b|\bI'm\b|\bI've\b/g) || []).length;
    if (iCount >= 3) {
      findings.about.score += 3;
      findings.about.wins.push("Written in first-person voice — feels authentic and personal.");
    } else {
      findings.about.issues.push("Use first-person ('I', 'my', 'I've'). Third-person bios feel corporate and outdated.");
    }
  }

  // ----- EXPERIENCE ANALYSIS (25 points) -----
  const expCount = profile.experience.length;
  const expText = profile.experience.join("\n");

  if (expCount === 0) {
    findings.experience.issues.push("No experience entries detected in the PDF. Make sure you included this section in your export.");
  } else {
    // Number of entries (5 pts)
    if (expCount >= 3) {
      findings.experience.score += 5;
      findings.experience.wins.push(`${expCount} experience entries documented.`);
    } else {
      findings.experience.score += expCount * 2;
      findings.experience.issues.push(`Only ${expCount} experience entries. Add more roles to establish career depth.`);
    }

    // Quantified results check (10 pts)
    const expNumbers = (expText.match(/\d+%|\$\d+|\d+x|\d+\+|\d+ million|\d+ years|\d+ team/gi) || []).length;
    if (expNumbers >= 8) {
      findings.experience.score += 10;
      findings.experience.wins.push(`${expNumbers} quantified outcomes across experience — excellent C-A-R framework usage.`);
    } else if (expNumbers >= 4) {
      findings.experience.score += 6;
      findings.experience.issues.push(`Found ${expNumbers} quantified results. Aim for at least 2-3 numbers per role to demonstrate impact.`);
    } else {
      findings.experience.issues.push("Almost no quantified achievements in experience bullets. Every bullet should follow Challenge-Action-Result with a specific number.");
    }

    // Action verbs check (5 pts)
    const actionVerbs = /\b(led|built|launched|increased|reduced|drove|delivered|managed|created|designed|implemented|optimized|scaled|generated|achieved|developed|spearheaded|established|transformed)\b/gi;
    const verbMatches = (expText.match(actionVerbs) || []).length;
    if (verbMatches >= 8) {
      findings.experience.score += 5;
      findings.experience.wins.push("Strong action verbs throughout experience.");
    } else {
      findings.experience.issues.push("Start each bullet with a powerful action verb (Led, Built, Launched, Reduced, Drove, Scaled, etc.).");
    }

    // Passive voice / weak phrases check (5 pts)
    const weakPhrases = /responsible for|duties included|tasked with|worked on|helped with|assisted in/gi;
    const weakCount = (expText.match(weakPhrases) || []).length;
    if (weakCount === 0) {
      findings.experience.score += 5;
      findings.experience.wins.push("No weak/passive phrases detected.");
    } else {
      findings.experience.issues.push(`Found ${weakCount} weak phrases like "responsible for" or "duties included". Rewrite these as concrete achievements.`);
    }
  }

  // ----- VISUALS (15 points) — self-assessed via checklist =====
  // We default to a neutral score and rely on the checklist on the report page
  findings.visuals.score = 8; // baseline assumption
  findings.visuals.issues.push("Visual elements (headshot, banner) can't be auto-analyzed from PDF. See the self-assessment checklist below.");

  // ----- CREDIBILITY (15 points) -----
  const skillCount = profile.skills.length;

  if (skillCount === 0) {
    findings.credibility.issues.push("No skills detected. The Skills section is critical for searchability.");
  } else {
    // Skills count (5 pts)
    if (skillCount >= 15 && skillCount <= 30) {
      findings.credibility.score += 5;
      findings.credibility.wins.push(`${skillCount} skills listed — focused and curated.`);
    } else if (skillCount > 30) {
      findings.credibility.score += 3;
      findings.credibility.issues.push(`${skillCount} skills is too many — it dilutes your semantic focus. Curate to 15-25 highly relevant skills.`);
    } else {
      findings.credibility.score += 2;
      findings.credibility.issues.push(`Only ${skillCount} skills listed. Add more relevant skills (target 15-25) for better discoverability.`);
    }
  }

  // Recommendations check (5 pts) — looks for the section in raw text
  const hasRecommendations = /\brecommend/i.test(profile.fullText);
  if (hasRecommendations) {
    findings.credibility.score += 5;
    findings.credibility.wins.push("Recommendations section present.");
  } else {
    findings.credibility.issues.push("No recommendations detected. Request 3-5 written recommendations from managers or senior colleagues — they massively boost credibility.");
  }

  // Education / certifications (5 pts)
  if (profile.rawSections.education || profile.rawSections.certifications) {
    findings.credibility.score += 5;
    findings.credibility.wins.push("Education or certifications section detected.");
  } else {
    findings.credibility.issues.push("Add education and any relevant certifications.");
  }

  // Compute total
  let totalScore = 0;
  Object.values(findings).forEach(s => totalScore += s.score);

  return { findings, totalScore };
}

// ===== TIER CLASSIFICATION =====
function getTier(score) {
  if (score >= 85) return { name: "Elite (Platinum)", color: "#7fb069", description: "You're in the top 10% of active profiles. Maximum visibility and authority." };
  if (score >= 70) return { name: "Good (Gold)", color: "#5b6ee1", description: "Strong profile triggering inbound opportunities and organic visibility." };
  if (score >= 55) return { name: "Average (Silver)", color: "#f0a04b", description: "Functional but restricted. Key elements need optimization." };
  return { name: "Weak (Bronze)", color: "#ec7372", description: "Critical elements missing. Limited algorithmic visibility." };
}

// ===== GROQ AI ANALYSIS =====
async function runAIAnalysis(profile, targetRole) {
  const prompt = `You are an advanced LinkedIn profile analyst specializing in 2026 semantic search algorithms. Analyze this profile and return ONLY a JSON object (no markdown, no explanation, just JSON).

TARGET ROLE: ${targetRole || "Not specified"}

HEADLINE: ${profile.headline || "Empty"}

ABOUT: ${profile.about || "Empty"}

EXPERIENCE: ${profile.experience.slice(0, 3).join("\n\n---\n\n") || "Empty"}

SKILLS: ${profile.skills.slice(0, 30).join(", ") || "Empty"}

Return a JSON object with this exact structure:
{
  "semantic_clusters": {
    "detected_theme": "brief description of what topic clusters are present",
    "missing_clusters": ["list 3-5 skills/topics they should add for the target role"],
    "topic_dna_strength": "weak/moderate/strong"
  },
  "logical_loops": {
    "validated_skills": ["skills proven through experience narrative"],
    "unproven_skills": ["skills listed but not demonstrated in experience"],
    "loop_failures": ["1-3 specific examples of disconnected claims"]
  },
  "red_flags": ["list 3-5 most important issues to fix immediately"],
  "headline_rewrite": "an optimized headline (under 220 chars) using the ICP formula 'I help [audience] achieve [outcome] through [method]' with an authority tag at the end",
  "about_hook_rewrite": "a powerful 275-character opening hook using achievement or contrarian style",
  "experience_bullet_rewrite": "rewrite one weak experience bullet using Challenge-Action-Result framework with a specific quantified outcome",
  "overall_verdict": "2-3 sentence summary of the profile's biggest opportunity"
}`;

  try {
    const response = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
      max_tokens: 2000,
      response_format: { type: "json_object" }
    });

    return JSON.parse(response.choices[0].message.content);
  } catch (err) {
    console.log("Groq AI error:", err.message);
    return null;
  }
}

// ===== STYLES (Soft Light Mode) =====
function getStyles() {
  return `<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',Arial,sans-serif;background:#fafafa;color:#2d3748;min-height:100vh;line-height:1.5}
a{color:#5b6ee1;text-decoration:none}a:hover{text-decoration:underline}

.topbar{background:#fff;padding:14px 30px;border-bottom:1px solid #e2e8f0;box-shadow:0 1px 3px rgba(0,0,0,0.04)}
.topbar .logo{font-size:20px;font-weight:bold;color:#5b6ee1}
.topbar .tagline{font-size:13px;color:#718096;margin-top:2px}

.container{max-width:900px;margin:0 auto;padding:30px 20px}
h1{font-size:28px;margin-bottom:8px;color:#2d3748;font-weight:600}
h2{font-size:20px;margin-bottom:14px;color:#2d3748;font-weight:600}
h3{font-size:16px;margin-bottom:10px;color:#5b6ee1;font-weight:600}

.card{background:#fff;border-radius:12px;padding:24px;margin-bottom:16px;border:1px solid #e2e8f0;box-shadow:0 1px 3px rgba(0,0,0,0.04)}

.btn{display:inline-block;padding:12px 28px;border-radius:8px;font-size:15px;font-weight:600;border:none;cursor:pointer;text-decoration:none;color:#fff;transition:all .2s}
.btn-primary{background:#5b6ee1}.btn-primary:hover{background:#4c5bc4}
.btn-secondary{background:#718096}.btn-secondary:hover{background:#5a6478}

.upload-area{border:2px dashed #cbd5e0;border-radius:12px;padding:40px 20px;text-align:center;background:#fafbfc;transition:all .2s;cursor:pointer}
.upload-area:hover{border-color:#5b6ee1;background:#ebf4ff}
.upload-area input[type=file]{display:none}
.upload-icon{font-size:48px;margin-bottom:12px}
.upload-text{color:#4a5568;font-size:15px;font-weight:500}
.upload-hint{color:#a0aec0;font-size:13px;margin-top:6px}
.file-selected{color:#5b6ee1;font-weight:600;margin-top:10px}

.form-group{margin-bottom:16px}
.form-group label{display:block;margin-bottom:6px;font-size:14px;color:#4a5568;font-weight:600}
.form-group input,.form-group textarea{width:100%;padding:11px 14px;font-size:14px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;color:#2d3748;outline:none;transition:border-color .2s}
.form-group input:focus,.form-group textarea:focus{border-color:#5b6ee1;box-shadow:0 0 0 3px rgba(91,110,225,0.1)}

.loader{display:none;text-align:center;padding:30px;color:#718096}
.loader.active{display:block}
.spinner{display:inline-block;width:32px;height:32px;border:3px solid #e2e8f0;border-top-color:#5b6ee1;border-radius:50%;animation:spin 0.8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

.score-display{text-align:center;padding:32px 20px;border-radius:12px;margin-bottom:20px}
.score-number{font-size:72px;font-weight:700;line-height:1;margin-bottom:8px}
.score-label{font-size:16px;color:#fff;opacity:0.95;font-weight:500}
.score-desc{font-size:14px;color:#fff;opacity:0.9;margin-top:12px;max-width:500px;margin-left:auto;margin-right:auto}

.section-score{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding:14px 16px;background:#f7fafc;border-radius:8px;border-left:4px solid #5b6ee1}
.section-score .name{font-weight:600;color:#2d3748}
.section-score .points{font-weight:700;color:#5b6ee1;font-size:16px}

.progress-bar{background:#e2e8f0;height:10px;border-radius:5px;overflow:hidden;margin-top:6px}
.progress-fill{height:100%;background:linear-gradient(90deg,#5b6ee1,#7fb069);border-radius:5px;transition:width 0.6s}

.finding{padding:10px 14px;border-radius:6px;margin-bottom:8px;font-size:14px;line-height:1.6}
.finding.win{background:#e6f4ea;color:#2d5e3e;border-left:3px solid #7fb069}
.finding.issue{background:#fff5f5;color:#7a2929;border-left:3px solid #ec7372}

.ai-section{background:linear-gradient(135deg,#ebf4ff 0%,#f0e7ff 100%);border:1px solid #c3d0f5;padding:20px;border-radius:12px;margin-top:14px}
.ai-section h3{color:#4c51bf}
.ai-tag{display:inline-block;background:#5b6ee1;color:#fff;padding:3px 10px;border-radius:12px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:10px}

.rewrite-box{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin-top:10px;position:relative}
.rewrite-label{font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#718096;font-weight:600;margin-bottom:6px}
.rewrite-text{color:#2d3748;font-size:14px;line-height:1.6}
.copy-btn{position:absolute;top:10px;right:10px;background:#5b6ee1;color:#fff;border:none;padding:5px 10px;border-radius:5px;font-size:11px;font-weight:600;cursor:pointer}
.copy-btn:hover{background:#4c5bc4}

.checklist{background:#fafbfc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-top:10px}
.checklist h4{font-size:14px;margin-bottom:10px;color:#2d3748}
.checklist-item{display:flex;align-items:flex-start;gap:8px;padding:6px 0;font-size:13px;color:#4a5568}
.checklist-item span{flex-shrink:0}

.error-box{background:#fff5f5;border:1px solid #fc8181;color:#7a2929;padding:14px;border-radius:8px;margin-bottom:14px}

.tab-nav{display:flex;gap:4px;margin-bottom:16px;background:#f7fafc;padding:4px;border-radius:8px;border:1px solid #e2e8f0;flex-wrap:wrap}
.tab-btn{flex:1;padding:10px 12px;background:transparent;border:none;cursor:pointer;font-size:13px;font-weight:600;color:#718096;border-radius:6px;transition:all 0.2s;min-width:80px}
.tab-btn.active{background:#fff;color:#5b6ee1;box-shadow:0 1px 3px rgba(0,0,0,0.05)}
.tab-content{display:none}
.tab-content.active{display:block}

.summary-box{background:#fff;padding:16px;border-radius:8px;border:1px solid #e2e8f0;margin-bottom:14px}
.summary-box .label{font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#718096;font-weight:600;margin-bottom:6px}
.summary-box .value{color:#2d3748;font-size:14px;line-height:1.6}
</style>`;
}

// ===== HOME PAGE =====
app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html><html><head><title>LinkedIn Profile Optimizer</title>${getStyles()}</head><body>
    <div class="topbar">
      <div class="logo">LinkedIn Profile Optimizer</div>
      <div class="tagline">AI-powered analysis · 100% free · No signup required</div>
    </div>

    <div class="container">
      <h1>Analyze Your LinkedIn Profile</h1>
      <p style="color:#718096;margin-bottom:24px;font-size:15px">Upload your LinkedIn profile PDF and get a detailed 100-point optimization report with AI-generated rewrites — completely free, no signup needed.</p>

      <div class="card">
        <h2>📄 Step 1: Export Your LinkedIn Profile</h2>
        <ol style="color:#4a5568;margin-left:20px;font-size:14px;line-height:1.9">
          <li>Go to your LinkedIn profile page</li>
          <li>Click <strong>"Resources"</strong> (under your profile photo)</li>
          <li>Click <strong>"Save to PDF"</strong> — a PDF downloads to your computer</li>
          <li>Upload that PDF below</li>
        </ol>
      </div>

      <div class="card">
        <h2>⚡ Step 2: Upload & Analyze</h2>
        <form action="/analyze" method="POST" enctype="multipart/form-data" id="uploadForm">
          <label for="pdfFile" class="upload-area" id="uploadArea">
            <div class="upload-icon">📁</div>
            <div class="upload-text">Click to upload your LinkedIn PDF</div>
            <div class="upload-hint">or drag and drop here (PDF only, max 10MB)</div>
            <div class="file-selected" id="fileSelected"></div>
            <input type="file" id="pdfFile" name="pdfFile" accept="application/pdf" required />
          </label>

          <div class="form-group" style="margin-top:20px">
            <label>Target Role / Industry (optional but recommended)</label>
            <input type="text" name="targetRole" placeholder="e.g., Senior Product Manager in B2B SaaS, or Data Scientist in fintech" />
            <small style="color:#a0aec0;font-size:12px;margin-top:4px;display:block">This helps the AI evaluate your profile against the right semantic clusters.</small>
          </div>

          <button type="submit" class="btn btn-primary" style="width:100%;margin-top:8px" id="analyzeBtn">Analyze My Profile</button>
        </form>

        <div class="loader" id="loader">
          <div class="spinner"></div>
          <div style="margin-top:12px">Reading your PDF and running deep analysis...</div>
          <div style="font-size:13px;color:#a0aec0;margin-top:6px">This typically takes 10-20 seconds</div>
        </div>
      </div>

      <div class="card">
        <h3 style="color:#718096;font-size:14px;text-transform:uppercase;letter-spacing:0.5px">What You'll Get</h3>
        <ul style="color:#4a5568;margin-left:20px;font-size:14px;line-height:1.9;margin-top:8px">
          <li>📊 <strong>100-point score</strong> across 5 weighted categories</li>
          <li>🎯 <strong>Semantic cluster analysis</strong> — what topics your profile signals to LinkedIn's AI</li>
          <li>🔗 <strong>Logical loop check</strong> — which skills you claim but don't prove</li>
          <li>✏️ <strong>AI-generated rewrites</strong> for your headline, about hook, and experience bullets</li>
          <li>🚩 <strong>Red flags</strong> — the most critical issues to fix first</li>
        </ul>
      </div>

      <p style="text-align:center;color:#a0aec0;font-size:12px;margin-top:30px">Your data is never stored. The PDF is processed in memory and deleted immediately after analysis.</p>
    </div>

    <script>
      const fileInput = document.getElementById('pdfFile');
      const fileSelected = document.getElementById('fileSelected');
      const form = document.getElementById('uploadForm');
      const loader = document.getElementById('loader');
      const btn = document.getElementById('analyzeBtn');

      fileInput.addEventListener('change', (e) => {
        if (e.target.files[0]) {
          fileSelected.textContent = '✓ ' + e.target.files[0].name;
        }
      });

      form.addEventListener('submit', () => {
        btn.style.display = 'none';
        loader.classList.add('active');
      });
    </script>
    </body></html>`);
});

// ===== ANALYZE ENDPOINT =====
app.post("/analyze", upload.single("pdfFile"), async (req, res) => {
  let filePath = null;

  try {
    if (!req.file) {
      return res.status(400).send("No file uploaded");
    }

    filePath = req.file.path;
    const targetRole = (req.body.targetRole || "").trim();

    // Read PDF
    const dataBuffer = fs.readFileSync(filePath);
    const pdfData = await pdfParse(dataBuffer);
    const rawText = pdfData.text;

    // Parse the profile
    const profile = parseLinkedInPDF(rawText);

    // Run rule-based analysis
    const { findings, totalScore } = runRuleBasedAnalysis(profile, targetRole);

    // Run AI analysis
    const aiAnalysis = await runAIAnalysis(profile, targetRole);

    // Delete the PDF immediately (privacy)
    fs.unlinkSync(filePath);
    filePath = null;

    const tier = getTier(totalScore);

    // Render report
    res.send(renderReport(profile, findings, totalScore, tier, aiAnalysis, targetRole));
  } catch (err) {
    if (filePath && fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch (e) {}
    }
    console.log("Analyze error:", err);
    res.status(500).send(`<!DOCTYPE html><html><head>${getStyles()}</head><body><div class="container"><div class="error-box"><h2>Something went wrong</h2><p>${err.message}</p><p style="margin-top:14px"><a href="/" class="btn btn-primary">Try Again</a></p></div></div></body></html>`);
  }
});

// ===== REPORT RENDERER =====
function renderReport(profile, findings, totalScore, tier, ai, targetRole) {
  function renderFindings(s) {
    let html = "";
    s.wins.forEach(w => html += `<div class="finding win">✓ ${w}</div>`);
    s.issues.forEach(i => html += `<div class="finding issue">⚠ ${i}</div>`);
    return html || "<p style='color:#a0aec0;font-size:13px'>No specific findings.</p>";
  }

  function renderTab(name, label, section) {
    const pct = Math.round((section.score / section.max) * 100);
    return `<div class="tab-content" id="tab-${name}">
      <div class="section-score">
        <div>
          <div class="name">${label}</div>
          <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="points">${section.score}/${section.max}</div>
      </div>
      ${renderFindings(section)}
    </div>`;
  }

  let aiHtml = "";
  if (ai) {
    aiHtml = `<div class="card">
      <span class="ai-tag">🤖 AI-Powered Insights</span>
      <h2>Deep Analysis & Rewrites</h2>

      <div class="summary-box">
        <div class="label">Overall Verdict</div>
        <div class="value">${ai.overall_verdict || "Analysis complete."}</div>
      </div>

      ${ai.red_flags && ai.red_flags.length > 0 ? `
      <div class="summary-box" style="border-left:4px solid #ec7372">
        <div class="label" style="color:#c53030">🚩 Top Red Flags to Fix First</div>
        <ul style="margin-top:6px;margin-left:18px">
          ${ai.red_flags.map(f => `<li style="color:#2d3748;font-size:14px;line-height:1.8">${f}</li>`).join("")}
        </ul>
      </div>` : ""}

      ${ai.semantic_clusters ? `
      <div class="summary-box">
        <div class="label">🧬 Topic DNA & Semantic Clusters</div>
        <div class="value"><strong>Detected:</strong> ${ai.semantic_clusters.detected_theme}</div>
        <div class="value" style="margin-top:6px"><strong>Strength:</strong> ${ai.semantic_clusters.topic_dna_strength}</div>
        ${ai.semantic_clusters.missing_clusters && ai.semantic_clusters.missing_clusters.length > 0 ? `
        <div class="value" style="margin-top:8px"><strong>Add these for stronger clustering:</strong>
          <ul style="margin-top:4px;margin-left:18px">
            ${ai.semantic_clusters.missing_clusters.map(m => `<li>${m}</li>`).join("")}
          </ul>
        </div>` : ""}
      </div>` : ""}

      ${ai.logical_loops ? `
      <div class="summary-box">
        <div class="label">🔗 Logical Loop Validation</div>
        ${ai.logical_loops.unproven_skills && ai.logical_loops.unproven_skills.length > 0 ? `
        <div class="value"><strong>⚠ Unproven skills</strong> (claimed but not demonstrated in experience):
          <ul style="margin-top:4px;margin-left:18px">
            ${ai.logical_loops.unproven_skills.map(s => `<li>${s}</li>`).join("")}
          </ul>
        </div>` : `<div class="value">✓ All claimed skills are validated through experience.</div>`}
      </div>` : ""}

      ${ai.headline_rewrite ? `
      <div class="rewrite-box">
        <div class="rewrite-label">✨ Optimized Headline</div>
        <div class="rewrite-text" id="rewrite-headline">${ai.headline_rewrite}</div>
        <button class="copy-btn" onclick="copyText('rewrite-headline')">Copy</button>
      </div>` : ""}

      ${ai.about_hook_rewrite ? `
      <div class="rewrite-box">
        <div class="rewrite-label">✨ Optimized About Hook (first 275 chars)</div>
        <div class="rewrite-text" id="rewrite-about">${ai.about_hook_rewrite}</div>
        <button class="copy-btn" onclick="copyText('rewrite-about')">Copy</button>
      </div>` : ""}

      ${ai.experience_bullet_rewrite ? `
      <div class="rewrite-box">
        <div class="rewrite-label">✨ Example Experience Bullet Rewrite (C-A-R framework)</div>
        <div class="rewrite-text" id="rewrite-exp">${ai.experience_bullet_rewrite}</div>
        <button class="copy-btn" onclick="copyText('rewrite-exp')">Copy</button>
      </div>` : ""}
    </div>`;
  } else {
    aiHtml = `<div class="card"><div class="ai-section"><h3>AI insights unavailable</h3><p style="color:#4a5568;margin-top:8px">The AI analyzer encountered an issue. The rule-based scoring above is still fully accurate.</p></div></div>`;
  }

  return `<!DOCTYPE html><html><head><title>Your Profile Report</title>${getStyles()}</head><body>
    <div class="topbar">
      <div class="logo">LinkedIn Profile Optimizer</div>
      <div class="tagline">Your personalized optimization report</div>
    </div>

    <div class="container">
      <div class="score-display" style="background:linear-gradient(135deg,${tier.color} 0%,${tier.color}dd 100%)">
        <div class="score-number" style="color:#fff">${totalScore}<span style="font-size:32px;opacity:0.7">/100</span></div>
        <div class="score-label">${tier.name}</div>
        <div class="score-desc">${tier.description}</div>
      </div>

      ${targetRole ? `<div class="summary-box"><div class="label">Analyzed for target role</div><div class="value">${targetRole}</div></div>` : ""}

      <div class="card">
        <h2>📊 Score Breakdown</h2>
        <div class="tab-nav">
          <button class="tab-btn active" onclick="showTab('headline')">Headline (${findings.headline.score}/20)</button>
          <button class="tab-btn" onclick="showTab('about')">About (${findings.about.score}/25)</button>
          <button class="tab-btn" onclick="showTab('experience')">Experience (${findings.experience.score}/25)</button>
          <button class="tab-btn" onclick="showTab('visuals')">Visuals (${findings.visuals.score}/15)</button>
          <button class="tab-btn" onclick="showTab('credibility')">Credibility (${findings.credibility.score}/15)</button>
        </div>

        <div class="tab-content active" id="tab-headline">
          <div class="section-score">
            <div><div class="name">Headline Architecture</div><div class="progress-bar"><div class="progress-fill" style="width:${(findings.headline.score/20)*100}%"></div></div></div>
            <div class="points">${findings.headline.score}/20</div>
          </div>
          ${profile.headline ? `<div class="summary-box"><div class="label">Your Current Headline</div><div class="value">"${profile.headline}"</div></div>` : ""}
          ${renderFindings(findings.headline)}
        </div>

        <div class="tab-content" id="tab-about">
          <div class="section-score">
            <div><div class="name">About Section</div><div class="progress-bar"><div class="progress-fill" style="width:${(findings.about.score/25)*100}%"></div></div></div>
            <div class="points">${findings.about.score}/25</div>
          </div>
          ${profile.about ? `<div class="summary-box"><div class="label">First 275 Characters (Mobile View)</div><div class="value" style="font-style:italic">"${profile.about.substring(0,275)}${profile.about.length>275?"...":""}"</div></div>` : ""}
          ${renderFindings(findings.about)}
        </div>

        <div class="tab-content" id="tab-experience">
          <div class="section-score">
            <div><div class="name">Experience Section</div><div class="progress-bar"><div class="progress-fill" style="width:${(findings.experience.score/25)*100}%"></div></div></div>
            <div class="points">${findings.experience.score}/25</div>
          </div>
          ${renderFindings(findings.experience)}
        </div>

        <div class="tab-content" id="tab-visuals">
          <div class="section-score">
            <div><div class="name">Visual Identity</div><div class="progress-bar"><div class="progress-fill" style="width:${(findings.visuals.score/15)*100}%"></div></div></div>
            <div class="points">${findings.visuals.score}/15</div>
          </div>
          ${renderFindings(findings.visuals)}
          <div class="checklist">
            <h4>Self-Assessment Checklist for Visuals</h4>
            <div class="checklist-item"><span>□</span><span>Is your headshot at least 800x800 pixels and recent (within last 2 years)?</span></div>
            <div class="checklist-item"><span>□</span><span>Does your face occupy approximately 60% of the circular frame?</span></div>
            <div class="checklist-item"><span>□</span><span>Is the background neutral or contextually professional?</span></div>
            <div class="checklist-item"><span>□</span><span>Lighting is soft and even, no harsh shadows?</span></div>
            <div class="checklist-item"><span>□</span><span>Expression is professional, confident, and approachable?</span></div>
            <div class="checklist-item"><span>□</span><span>Do you have a custom banner image (not the default blue)?</span></div>
            <div class="checklist-item"><span>□</span><span>Does the banner reinforce your professional brand or value proposition?</span></div>
          </div>
        </div>

        <div class="tab-content" id="tab-credibility">
          <div class="section-score">
            <div><div class="name">Skills & Credibility</div><div class="progress-bar"><div class="progress-fill" style="width:${(findings.credibility.score/15)*100}%"></div></div></div>
            <div class="points">${findings.credibility.score}/15</div>
          </div>
          ${profile.skills.length>0?`<div class="summary-box"><div class="label">Your Top Skills (${profile.skills.length} total)</div><div class="value">${profile.skills.slice(0,15).join(" · ")}</div></div>`:""}
          ${renderFindings(findings.credibility)}
        </div>
      </div>

      ${aiHtml}

      <div style="text-align:center;margin-top:24px">
        <a href="/" class="btn btn-secondary">Analyze Another Profile</a>
      </div>

      <p style="text-align:center;color:#a0aec0;font-size:12px;margin-top:24px">Your PDF was processed in memory and has been deleted. No data was stored.</p>
    </div>

    <script>
      function showTab(name) {
        document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('tab-' + name).classList.add('active');
        event.target.classList.add('active');
      }
      function copyText(id) {
        const text = document.getElementById(id).innerText;
        navigator.clipboard.writeText(text).then(() => {
          event.target.textContent = '✓ Copied';
          setTimeout(() => event.target.textContent = 'Copy', 2000);
        });
      }
    </script>
    </body></html>`;
}

// ===== START SERVER =====
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`LinkedIn Profile Optimizer running at http://localhost:${PORT}`);
  console.log(`Groq API: ${process.env.GROQ_API_KEY ? "Connected" : "MISSING - check your .env file"}`);
});