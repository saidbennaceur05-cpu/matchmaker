import { storage } from "@forge/api";
import Resolver from "@forge/resolver";

const resolver = new Resolver();

// ==================
// Projects in storage
// ==================
const PROJECTS_KEY = "projects-v1";

function makeProjectId() {
  return `proj-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function loadProjects() {
  const stored = await storage.get(PROJECTS_KEY);
  return Array.isArray(stored) ? stored : [];
}

async function saveProjects(projects) {
  await storage.set(PROJECTS_KEY, projects.slice(0, 500));
}

async function loadLikeCounts(projectIds) {
  const entries = await Promise.all(
    projectIds.map(async (id) => {
      const count = await storage.get(`likeCount-${id}`);
      return [id, typeof count === "number" ? count : 0];
    })
  );
  return Object.fromEntries(entries);
}

// =========================
// Project and profile seeds
// =========================
const PROJECT_TEMPLATES = [
  {
    id: "proj-ai-copilot",
    title: "AI Sprint Copilot",
    summary: "Pair with engineers to automate status updates, standups, and grooming.",
    ownerId: "owner-ai",
    ownerName: "Ava (AI Ops)",
    stage: "MVP ready",
    availability: "5-8 hrs/week",
    timezone: "UTC-5",
    techStack: ["React", "Node.js", "OpenAI", "PostgreSQL"],
    skillsNeeded: ["React", "Node.js", "Prompt Design", "API Design"],
    rolesOpen: ["Fullstack partner", "Product thinker"],
    tags: ["AI", "Automation", "Frontend"],
  },
  {
    id: "proj-platform-insights",
    title: "Developer Insights Hub",
    summary: "Build a lightweight portal to visualize DORA metrics and service health.",
    ownerId: "self",
    ownerName: "You",
    stage: "Discovery",
    availability: "3-5 hrs/week",
    timezone: "UTC",
    techStack: ["TypeScript", "GraphQL", "React", "DynamoDB"],
    skillsNeeded: ["TypeScript", "APM", "Observability"],
    rolesOpen: ["Data viz lead", "Platform partner"],
    tags: ["Platform", "Data", "Frontend"],
  },
  {
    id: "proj-design-collab",
    title: "Design System Refresh",
    summary: "Help ship a new component set and accessibility pass for the design system.",
    ownerId: "owner-design",
    ownerName: "Jordan (Design)",
    stage: "In-flight",
    availability: "5-10 hrs/week",
    timezone: "UTC+1",
    techStack: ["React", "Storybook", "Accessibility"],
    skillsNeeded: ["React", "Accessibility", "Design Tokens"],
    rolesOpen: ["Accessibility advocate", "Component maintainer"],
    tags: ["Design", "Accessibility", "UI"],
  },
];

const baseProfile = (userId) => ({
  userId,
  skills: [],
  interests: [],
  availability: "5-8 hours/week",
  techStack: [],
  preferredStack: [],
  timezone: "UTC",
  goals: "",
  onboarded: false,
  updatedAt: new Date().toISOString(),
});

// =========
// Resolvers
// =========

resolver.define("getText", async () => {
  return "✅ MatchMaker UI Loaded";
});

// ---- Profile + Feed ----
resolver.define("bootstrap", async ({ context }) => {
  const userId = context.accountId;

  const profile = await loadProfile(userId);
  const outgoing = await loadRequests(`requests-outgoing-${userId}`);
  const incoming = await loadRequests(`requests-incoming-${userId}`);

  // feed
  let projects = await buildFeed(userId, profile, outgoing);

  // likes (per user)
  const userLikesKey = `likes-${userId}`;
  const storedLikes = await storage.get(userLikesKey);
  const likes = Array.isArray(storedLikes) ? storedLikes : [];

  // like counts (per project)
  const ids = projects.map((p) => p.id);
  const likeCounts = await loadLikeCounts(ids);

  // inject into projects
  projects = projects.map((p) => ({
    ...p,
    likeCount: likeCounts[p.id] || 0,
  }));

  const stats = buildStats(profile, outgoing, incoming);

  return {
    success: true,
    profile,
    projects,
    requests: { outgoing, incoming },
    stats,
    likes,       // ✅ array of liked projectIds for this user
    likeCounts,  // ✅ map of { projectId: count }
  };
});

resolver.define("saveProfile", async ({ payload, context }) => {
  const userId = context.accountId;
  const profile = await persistProfile(userId, payload);

  const outgoing = await loadRequests(`requests-outgoing-${userId}`);
  const incoming = await loadRequests(`requests-incoming-${userId}`);

  let projects = await buildFeed(userId, profile, outgoing);

  const userLikesKey = `likes-${userId}`;
  const storedLikes = await storage.get(userLikesKey);
  const likes = Array.isArray(storedLikes) ? storedLikes : [];

  const ids = projects.map((p) => p.id);
  const likeCounts = await loadLikeCounts(ids);

  projects = projects.map((p) => ({
    ...p,
    likeCount: likeCounts[p.id] || 0,
  }));

  const stats = buildStats(profile, outgoing, incoming);

  return {
    success: true,
    profile,
    projects,
    requests: { outgoing, incoming },
    stats,
    likes,
    likeCounts,
  };
});

resolver.define("getProjects", async ({ context }) => {
  const userId = context.accountId;
  const profile = await loadProfile(userId);
  const outgoing = await loadRequests(`requests-outgoing-${userId}`);

  let projects = await buildFeed(userId, profile, outgoing);

  const ids = projects.map((p) => p.id);
  const likeCounts = await loadLikeCounts(ids);

  projects = projects.map((p) => ({
    ...p,
    likeCount: likeCounts[p.id] || 0,
  }));

  return { success: true, projects, likeCounts };
});

// ---- Requests ----
resolver.define("requestToJoin", async ({ payload, context }) => {
  const userId = context.accountId;
  const { projectId } = payload;

  const profile = await loadProfile(userId);
  const projectsForUser = await getProjectsForUser(userId);
  const targetProject = projectsForUser.find((project) => project.id === projectId);

  if (!targetProject) {
    return { success: false, message: "Project not found" };
  }

  if (targetProject.ownerId === userId) {
    return { success: false, message: "You can't request to join your own project." };
  }

  const match = calculateMatch(profile, targetProject);
  const request = await persistRequest(userId, targetProject, match);

  const outgoing = await loadRequests(`requests-outgoing-${userId}`);
  const incoming = await loadRequests(`requests-incoming-${userId}`);

  let projects = await buildFeed(userId, profile, outgoing);

  const ids = projects.map((p) => p.id);
  const likeCounts = await loadLikeCounts(ids);

  projects = projects.map((p) => ({
    ...p,
    likeCount: likeCounts[p.id] || 0,
  }));

  const stats = buildStats(profile, outgoing, incoming);

  return {
    success: true,
    request,
    projects,
    requests: { outgoing, incoming },
    stats,
    likeCounts,
  };
});

resolver.define("respondToRequest", async ({ payload, context }) => {
  const userId = context.accountId;
  const { requestId, decision } = payload;

  const incomingKey = `requests-incoming-${userId}`;
  const incoming = await loadRequests(incomingKey);

  const updatedIncoming = incoming.map((request) =>
    request.id === requestId
      ? {
          ...request,
          status: decision,
          decisionBy: userId,
          decidedAt: new Date().toISOString(),
        }
      : request
  );
  await storage.set(incomingKey, updatedIncoming);

  const target = incoming.find((request) => request.id === requestId);
  if (target) {
    const outgoingKey = `requests-outgoing-${target.requesterId}`;
    const outgoing = await loadRequests(outgoingKey);
    const updatedOutgoing = outgoing.map((request) =>
      request.id === requestId ? { ...request, status: decision } : request
    );
    await storage.set(outgoingKey, updatedOutgoing);
  }

  const profile = await loadProfile(userId);
  const outgoingForUser = await loadRequests(`requests-outgoing-${userId}`);
  const stats = buildStats(profile, outgoingForUser, updatedIncoming);

  return {
    success: true,
    requests: { outgoing: outgoingForUser, incoming: updatedIncoming },
    stats,
  };
});

// ---- Projects CRUD (Storage) ----
resolver.define("createProject", async ({ payload, context }) => {
  const userId = context.accountId;
  const now = new Date().toISOString();

  const project = {
    id: makeProjectId(),
    ownerId: userId,
    ownerName: payload.ownerName || "You",
    title: payload.title || "Untitled project",
    summary: payload.summary || "",
    stage: payload.stage || "Discovery",
    availability: payload.availability || "3-5 hrs/week",
    timezone: payload.timezone || "UTC",
    techStack: normalizeList(payload.techStack),
    skillsNeeded: normalizeList(payload.skillsNeeded),
    rolesOpen: normalizeList(payload.rolesOpen),
    tags: normalizeList(payload.tags),
    createdAt: now,
    updatedAt: now,
  };

  const projects = await loadProjects();
  await saveProjects([project, ...projects]);

  // initialize like count for new project (optional)
  await storage.set(`likeCount-${project.id}`, 0);

  return { success: true, project };
});

resolver.define("listProjects", async () => {
  const projects = await loadProjects();

  const ids = projects.map((p) => p.id);
  const likeCounts = await loadLikeCounts(ids);

  const withCounts = projects.map((p) => ({
    ...p,
    likeCount: likeCounts[p.id] || 0,
  }));

  return { success: true, projects: withCounts, likeCounts };
});

resolver.define("deleteProject", async ({ payload, context }) => {
  const userId = context.accountId;
  const { projectId } = payload;

  const projects = await loadProjects();
  const target = projects.find((p) => p.id === projectId);
  if (!target) return { success: false, message: "Project not found" };
  if (target.ownerId !== userId) return { success: false, message: "Not allowed" };

  const updated = projects.filter((p) => p.id !== projectId);
  await saveProjects(updated);

  // clean like count (optional)
  await storage.delete(`likeCount-${projectId}`);

  return { success: true };
});

// ---- Likes (User + Project count) ----
resolver.define("toggleLike", async ({ payload, context }) => {
  const userId = context.accountId;
  const { projectId } = payload;

  const key = `likes-${userId}`;
  const stored = await storage.get(key);
  const likes = Array.isArray(stored) ? stored : [];

  const has = likes.includes(projectId);
  const updatedLikes = has ? likes.filter((id) => id !== projectId) : [projectId, ...likes];

  // store per-user likes
  await storage.set(key, updatedLikes.slice(0, 500));

  // update per-project counter
  const countKey = `likeCount-${projectId}`;
  const currentCountRaw = await storage.get(countKey);
  const currentCount = typeof currentCountRaw === "number" ? currentCountRaw : 0;

  const nextCount = Math.max(0, currentCount + (has ? -1 : 1));
  await storage.set(countKey, nextCount);

  return {
    success: true,
    liked: !has,
    likes: updatedLikes,
    likeCount: nextCount,
    projectId,
  };
});

export const handler = resolver.getDefinitions();

// ===========
// Data helpers
// ===========
async function loadProfile(userId) {
  const cached = await storage.get(`profile-${userId}`);
  if (cached) return cached;

  const profile = baseProfile(userId);
  await storage.set(`profile-${userId}`, profile);
  return profile;
}

async function persistProfile(userId, payload) {
  const now = new Date().toISOString();

  const profile = {
    ...baseProfile(userId),
    ...payload,
    userId,
    skills: normalizeList(payload.skills),
    interests: normalizeList(payload.interests),
    techStack: normalizeList(payload.techStack || payload.stack),
    preferredStack: normalizeList(payload.preferredStack || payload.techStack),
    availability: payload.availability || "5-8 hours/week",
    goals: payload.goals || "",
    onboarded: true,
    updatedAt: now,
  };

  await storage.set(`profile-${userId}`, profile);
  return profile;
}

async function loadRequests(key) {
  const stored = await storage.get(key);
  return Array.isArray(stored) ? stored : [];
}

async function persistRequest(userId, project, match) {
  const now = new Date().toISOString();

  const request = {
    id: `req-${Date.now()}`,
    projectId: project.id,
    projectTitle: project.title,
    ownerId: project.ownerId,
    ownerName: project.ownerName,
    requesterId: userId,
    status: "pending",
    score: match.score,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    stackOverlap: match.stackOverlap,
    availabilityNote: match.availabilityNote,
    aiSummary: match.narrative,
    createdAt: now,
  };

  const outgoingKey = `requests-outgoing-${userId}`;
  const incomingKey = `requests-incoming-${project.ownerId}`;

  const outgoing = [request, ...(await loadRequests(outgoingKey))].slice(0, 50);
  const incoming = [request, ...(await loadRequests(incomingKey))].slice(0, 50);

  await storage.set(outgoingKey, outgoing);
  await storage.set(incomingKey, incoming);

  return request;
}

async function buildFeed(userId, profile, outgoingRequests) {
  const projects = await getProjectsForUser(userId);

  return projects.map((project) => {
    const match = calculateMatch(profile, project);
    const request = outgoingRequests.find((item) => item.projectId === project.id);

    return {
      ...project,
      match,
      status: request?.status || "new",
      requestId: request?.id || null,
    };
  });
}

async function getProjectsForUser(userId) {
  const stored = await loadProjects();
  const base = stored.length ? stored : PROJECT_TEMPLATES;

  return base.map((project) => {
    if (project.ownerId === "self") {
      return { ...project, ownerId: userId, ownerName: "You" };
    }
    return project;
  });
}

function calculateMatch(profile, project) {
  const skills = profile.skills || [];
  const interests = profile.interests || [];
  const techStack = profile.techStack || [];

  const matchedSkills = (project.skillsNeeded || []).filter((skill) => skills.includes(skill));
  const missingSkills = (project.skillsNeeded || []).filter((skill) => !skills.includes(skill));
  const stackOverlap = (project.techStack || []).filter((tool) => techStack.includes(tool));

  const interestHit =
    interests.filter((interest) =>
      project.tags?.some((tag) => tag.toLowerCase().includes(interest.toLowerCase()))
    ).length > 0;

  const skillScore =
    project.skillsNeeded?.length > 0 ? matchedSkills.length / project.skillsNeeded.length : 0;
  const stackScore =
    project.techStack?.length > 0 ? stackOverlap.length / project.techStack.length : 0;

  const availabilityScore = profile.availability ? 0.1 : 0;
  const interestScore = interestHit ? 0.1 : 0;

  const rawScore = skillScore * 0.6 + stackScore * 0.2 + availabilityScore + interestScore;
  const score = Number(Math.min(0.98, Math.max(0.05, rawScore))).toFixed(2);

  return {
    score: Number(score),
    matchedSkills,
    missingSkills,
    stackOverlap,
    probability: Math.round(Number(score) * 100),
    availabilityNote: profile.availability || "Availability not set",
    narrative: buildNarrative({ matchedSkills, missingSkills, stackOverlap, score }),
  };
}

function buildNarrative({ matchedSkills, missingSkills, stackOverlap, score }) {
  const highlights = [];

  if (matchedSkills.length) highlights.push(`Matches ${matchedSkills.join(", ")}`);
  if (stackOverlap.length) highlights.push(`Tech you know: ${stackOverlap.join(", ")}`);
  if (missingSkills.length && score < 0.7)
    highlights.push(`Growth areas: ${missingSkills.join(", ")}`);
  if (!highlights.length) highlights.push("Great chance to broaden your stack.");

  return highlights.join(" • ");
}

function buildStats(profile, outgoing, incoming) {
  const pending = outgoing.filter((request) => request.status === "pending").length;
  const accepted = outgoing.filter((request) => request.status === "accepted").length;

  return {
    skillsCount: profile.skills?.length || 0,
    sent: outgoing.length,
    pending,
    accepted,
    inbound: incoming.length,
    lastUpdated: profile.updatedAt,
  };
}

function normalizeList(value) {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}
