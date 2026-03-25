import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@forge/bridge";

function Tag({ children }) {
  return <span style={styles.tag}>{children}</span>;
}

function Pill({ active, onClick, children }) {
  return (
    <button onClick={onClick} style={{ ...styles.pill, ...(active ? styles.pillActive : null) }}>
      {children}
    </button>
  );
}

export default function App() {
  const [tab, setTab] = useState("feed"); // feed | post | profile | inbox | likes
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [profile, setProfile] = useState(null);
  const [projects, setProjects] = useState([]);
  const [requests, setRequests] = useState({ outgoing: [], incoming: [] });
  const [stats, setStats] = useState(null);

  const [index, setIndex] = useState(0);
  const current = projects[index];

  // ---- Likes ----
  const [likes, setLikes] = useState([]); // array of projectIds

  // ---- Post state ----
  const [posting, setPosting] = useState(false);
  const [myPosts, setMyPosts] = useState([]);
  const [postForm, setPostForm] = useState({
    title: "",
    summary: "",
    stage: "Discovery",
    availability: "3-5 hrs/week",
    timezone: "UTC",
    techStack: "",
    skillsNeeded: "",
    rolesOpen: "",
    tags: "",
  });

  const completeness = useMemo(() => {
    if (!profile) return 0;
    const fields = ["skills", "interests", "availability"];
    const filled = fields.filter((k) => {
      const v = profile[k];
      return Array.isArray(v) ? v.length > 0 : String(v || "").trim().length > 0;
    }).length;
    return Math.round((filled / fields.length) * 100);
  }, [profile]);

  async function bootstrap() {
    try {
      setErr("");
      setLoading(true);
      const res = await invoke("bootstrap");
      if (!res?.success) throw new Error(res?.message || "Bootstrap failed");

      setProfile(res.profile);
      setProjects(res.projects || []);
      setRequests(res.requests || { outgoing: [], incoming: [] });
      setStats(res.stats || null);

      // likes are optional — if backend returns them, we use them.
      setLikes(res.likes || []);

      setIndex(0);
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    bootstrap();
  }, []);

  function nextCard() {
    setIndex((i) => (i + 1 < projects.length ? i + 1 : 0));
  }

  async function requestToJoin(projectId) {
    try {
      setErr("");
      const res = await invoke("requestToJoin", { projectId });
      if (!res?.success) throw new Error(res?.message || "Request failed");
      setProjects(res.projects || []);
      setRequests(res.requests || requests);
      setStats(res.stats || stats);
      nextCard();
    } catch (e) {
      setErr(e?.message || String(e));
    }
  }

  async function respondToRequest(requestId, decision) {
    try {
      setErr("");
      const res = await invoke("respondToRequest", { requestId, decision });
      if (!res?.success) throw new Error(res?.message || "Respond failed");
      setRequests(res.requests || requests);
      setStats(res.stats || stats);
    } catch (e) {
      setErr(e?.message || String(e));
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    try {
      setErr("");
      const payload = {
        skills: profile.skills,
        interests: profile.interests,
        techStack: profile.techStack,
        availability: profile.availability,
        timezone: profile.timezone,
        goals: profile.goals,
      };
      const res = await invoke("saveProfile", payload);
      if (!res?.success) throw new Error(res?.message || "Save failed");

      setProfile(res.profile);
      setProjects(res.projects || []);
      setRequests(res.requests || requests);
      setStats(res.stats || stats);

      // optional
      setLikes(res.likes || likes);

      setTab("feed");
    } catch (e) {
      setErr(e?.message || String(e));
    }
  }

  // -------- Likes --------
  async function toggleLike(projectId) {
    try {
      setErr("");
      const res = await invoke("toggleLike", { projectId });
      if (!res?.success) throw new Error(res?.message || "Like failed");
      setLikes(res.likes || []);
    } catch (e) {
      setErr(e?.message || String(e));
    }
  }

  const likedProjects = useMemo(() => {
    const likeSet = new Set(likes);
    return projects.filter((p) => likeSet.has(p.id));
  }, [likes, projects]);

  // -------- Projects CRUD (storage) --------
  async function refreshPosts() {
    try {
      setErr("");
      const res = await invoke("listProjects");
      if (!res?.success) throw new Error(res?.message || "List projects failed");
      const all = res.projects || [];
      const mine = profile?.userId ? all.filter((p) => p.ownerId === profile.userId) : [];
      setMyPosts(mine);
    } catch (e) {
      setErr(e?.message || String(e));
    }
  }

  async function createProject(e) {
    e.preventDefault();
    try {
      setErr("");
      setPosting(true);

      const payload = {
        ...postForm,
        ownerName: "You",
      };

      const res = await invoke("createProject", payload);
      if (!res?.success) throw new Error(res?.message || "Create project failed");

      setPostForm({
        title: "",
        summary: "",
        stage: "Discovery",
        availability: "3-5 hrs/week",
        timezone: "UTC",
        techStack: "",
        skillsNeeded: "",
        rolesOpen: "",
        tags: "",
      });

      await bootstrap();
      await refreshPosts();
      setTab("feed");
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setPosting(false);
    }
  }

  async function deleteProject(projectId) {
    try {
      setErr("");
      const res = await invoke("deleteProject", { projectId });
      if (!res?.success) throw new Error(res?.message || "Delete failed");
      await bootstrap();
      await refreshPosts();
    } catch (e) {
      setErr(e?.message || String(e));
    }
  }

  useEffect(() => {
    if (tab === "post" && profile) refreshPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, profile?.userId]);

  if (loading) {
    return (
      <div style={styles.page}>
        <div style={styles.shell}>
          <h2 style={{ margin: 0 }}>MatchMaker</h2>
          <p style={{ color: "#666" }}>Loading…</p>
        </div>
      </div>
    );
  }

  const isOwn = current && profile && current.ownerId === profile.userId;
  const isLiked = current && likes.includes(current.id);

  return (
    <div style={styles.page}>
      <div style={styles.shell}>
        <div style={styles.topbar}>
          <div style={styles.brand}>
            <span style={{ fontSize: 18 }}>💘</span>
            <span style={{ fontWeight: 900 }}>MatchMaker</span>
            <span style={{ color: "#666", fontSize: 12 }}>AI collaboration matching</span>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Pill active={tab === "feed"} onClick={() => setTab("feed")}>Feed</Pill>
            <Pill active={tab === "likes"} onClick={() => setTab("likes")}>Likes</Pill>
            <Pill active={tab === "post"} onClick={() => setTab("post")}>Post</Pill>
            <Pill active={tab === "profile"} onClick={() => setTab("profile")}>Profile</Pill>
            <Pill active={tab === "inbox"} onClick={() => setTab("inbox")}>Owner inbox</Pill>
          </div>
        </div>

        {err ? (
          <div style={styles.error}>
            <b>Error:</b> {err}{" "}
            <button style={styles.smallBtn} onClick={bootstrap}>Retry</button>
          </div>
        ) : null}

        <div style={styles.grid}>
          {/* Main */}
          <div style={styles.card}>
            {tab === "feed" && (
              <div style={styles.bigCard}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.h1}>Discover projects</div>
                    <div style={styles.muted}>One project at a time. Like or request to join.</div>
                  </div>
                  <div style={styles.miniStats}>
                    <Tag>Profile: {completeness}%</Tag>
                    {stats ? <Tag>Sent: {stats.sent}</Tag> : null}
                    {stats ? <Tag>Pending: {stats.pending}</Tag> : null}
                    <Tag>Likes: {likes.length}</Tag>
                  </div>
                </div>

                <div style={styles.cardBody}>
                  {!current ? (
                    <div style={styles.hero}>
                      <div style={{ fontWeight: 900, fontSize: 18 }}>No projects</div>
                      <div style={styles.muted}>Go to “Post” and create the first project.</div>
                    </div>
                  ) : (
                    <div style={styles.hero}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <div>
                          <div style={{ fontSize: 24, fontWeight: 900 }}>{current.title}</div>
                          <div style={styles.muted}>
                            Owner: {current.ownerName} • {current.availability} • {current.timezone}
                          </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontWeight: 900 }}>Match</div>
                          <div style={{ fontSize: 22, fontWeight: 900 }}>
                            {current.match?.probability ?? Math.round((current.match?.score ?? 0) * 100)}%
                          </div>
                        </div>
                      </div>

                      <p style={{ marginTop: 10, lineHeight: 1.45 }}>{current.summary}</p>

                      <div style={styles.tags}>
                        <Tag>Stage: {current.stage}</Tag>
                        <Tag>Status: {current.status}</Tag>
                        {isOwn ? <Tag>✅ Your project</Tag> : null}
                        {isLiked ? <Tag>❤️ Liked</Tag> : null}
                      </div>

                      <div style={styles.section}>
                        <div style={styles.sectionTitle}>Roles open</div>
                        <div style={styles.tags}>
                          {(current.rolesOpen || []).length ? (
                            (current.rolesOpen || []).map((s) => <Tag key={s}>{s}</Tag>)
                          ) : (
                            <span style={styles.muted}>—</span>
                          )}
                        </div>
                      </div>

                      <div style={styles.section}>
                        <div style={styles.sectionTitle}>Skills needed</div>
                        <div style={styles.tags}>
                          {(current.skillsNeeded || []).map((s) => <Tag key={s}>{s}</Tag>)}
                        </div>
                      </div>

                      <div style={styles.section}>
                        <div style={styles.sectionTitle}>Tech stack</div>
                        <div style={styles.tags}>
                          {(current.techStack || []).map((s) => <Tag key={s}>{s}</Tag>)}
                        </div>
                      </div>

                      <div style={styles.section}>
                        <div style={styles.sectionTitle}>AI summary</div>
                        <div style={styles.muted}>{current.match?.narrative || "—"}</div>
                      </div>
                    </div>
                  )}
                </div>

                <div style={styles.actions}>
                  <button style={{ ...styles.btn, ...styles.btnGhost }} onClick={nextCard}>
                    Skip
                  </button>

                  <button
                    style={{ ...styles.btn, ...styles.btnGhost }}
                    onClick={() => current && toggleLike(current.id)}
                    disabled={!current}
                    title="React to this project (like/save)"
                  >
                    {isLiked ? "❤️ Liked" : "❤️ Like"}
                  </button>

                  <button
                    style={{ ...styles.btn, ...styles.btnPrimary }}
                    onClick={() => current && requestToJoin(current.id)}
                    disabled={
                      !current ||
                      isOwn ||
                      current.status === "pending" ||
                      current.status === "accepted"
                    }
                    title={isOwn ? "You can’t request your own project" : "Request to join"}
                  >
                    {isOwn
                      ? "Your project"
                      : current?.status === "pending"
                      ? "Pending…"
                      : current?.status === "accepted"
                      ? "Matched ✅"
                      : "Request to join"}
                  </button>
                </div>
              </div>
            )}

            {tab === "likes" && (
              <div style={{ padding: 14 }}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.h1}>Liked projects</div>
                    <div style={styles.muted}>Your reactions are stored per account.</div>
                  </div>
                  <div style={styles.miniStats}>
                    <Tag>Total: {likes.length}</Tag>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                  {likedProjects.length === 0 ? (
                    <div style={styles.hero}>
                      <div style={{ fontWeight: 900 }}>No likes yet</div>
                      <div style={styles.muted}>Go to Feed and tap ❤️ Like.</div>
                    </div>
                  ) : (
                    likedProjects.map((p) => (
                      <div key={p.id} style={styles.item}>
                        <div style={{ fontWeight: 900 }}>{p.title}</div>
                        <div style={styles.muted}>
                          {p.ownerName} • {p.stage} • {p.availability}
                        </div>
                        <div style={{ marginTop: 6 }}>{p.summary}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === "post" && (
              <div style={{ padding: 14 }}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.h1}>Post a project</div>
                    <div style={styles.muted}>People can like and request to join your post.</div>
                  </div>
                  <div style={styles.miniStats}>
                    <Tag>My posts: {myPosts.length}</Tag>
                  </div>
                </div>

                <form onSubmit={createProject} style={{ marginTop: 12 }}>
                  <div style={styles.formGrid}>
                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={styles.label}>Title</div>
                      <input
                        style={styles.input}
                        value={postForm.title}
                        onChange={(e) => setPostForm((p) => ({ ...p, title: e.target.value }))}
                        placeholder="e.g. StudyConnect App"
                        required
                      />
                    </div>

                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={styles.label}>Summary</div>
                      <textarea
                        style={styles.textarea}
                        value={postForm.summary}
                        onChange={(e) => setPostForm((p) => ({ ...p, summary: e.target.value }))}
                        placeholder="Describe the project and what you need…"
                        required
                      />
                    </div>

                    <div>
                      <div style={styles.label}>Stage</div>
                      <input
                        style={styles.input}
                        value={postForm.stage}
                        onChange={(e) => setPostForm((p) => ({ ...p, stage: e.target.value }))}
                        placeholder="Discovery / In-flight / MVP ready"
                      />
                    </div>

                    <div>
                      <div style={styles.label}>Availability</div>
                      <input
                        style={styles.input}
                        value={postForm.availability}
                        onChange={(e) => setPostForm((p) => ({ ...p, availability: e.target.value }))}
                        placeholder="3-5 hrs/week"
                      />
                    </div>

                    <div>
                      <div style={styles.label}>Timezone</div>
                      <input
                        style={styles.input}
                        value={postForm.timezone}
                        onChange={(e) => setPostForm((p) => ({ ...p, timezone: e.target.value }))}
                        placeholder="UTC"
                      />
                    </div>

                    <div>
                      <div style={styles.label}>Roles open (comma)</div>
                      <input
                        style={styles.input}
                        value={postForm.rolesOpen}
                        onChange={(e) => setPostForm((p) => ({ ...p, rolesOpen: e.target.value }))}
                        placeholder="Frontend, Backend, UX"
                      />
                    </div>

                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={styles.label}>Skills needed (comma)</div>
                      <input
                        style={styles.input}
                        value={postForm.skillsNeeded}
                        onChange={(e) => setPostForm((p) => ({ ...p, skillsNeeded: e.target.value }))}
                        placeholder="React, Node.js, UI/UX"
                      />
                    </div>

                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={styles.label}>Tech stack (comma)</div>
                      <input
                        style={styles.input}
                        value={postForm.techStack}
                        onChange={(e) => setPostForm((p) => ({ ...p, techStack: e.target.value }))}
                        placeholder="React, TypeScript, Forge"
                      />
                    </div>

                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={styles.label}>Tags (comma)</div>
                      <input
                        style={styles.input}
                        value={postForm.tags}
                        onChange={(e) => setPostForm((p) => ({ ...p, tags: e.target.value }))}
                        placeholder="AI, Education, Frontend"
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                    <button type="button" style={{ ...styles.btn, ...styles.btnGhost }} onClick={refreshPosts}>
                      Refresh posts
                    </button>
                    <button type="submit" style={{ ...styles.btn, ...styles.btnPrimary }} disabled={posting}>
                      {posting ? "Posting…" : "Publish project"}
                    </button>
                  </div>
                </form>

                <div style={{ marginTop: 14 }}>
                  <div style={{ fontWeight: 900, marginBottom: 8 }}>My projects</div>
                  {myPosts.length === 0 ? (
                    <div style={styles.hero}>
                      <div style={{ fontWeight: 900 }}>No posts yet</div>
                      <div style={styles.muted}>Publish your first project above.</div>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {myPosts.map((p) => (
                        <div key={p.id} style={styles.item}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                            <div>
                              <div style={{ fontWeight: 900 }}>{p.title}</div>
                              <div style={styles.muted}>
                                {p.stage} • {p.availability} • {p.timezone}
                              </div>
                            </div>
                            <button style={styles.smallBtn} onClick={() => deleteProject(p.id)}>
                              Delete
                            </button>
                          </div>
                          <div style={{ marginTop: 8 }}>{p.summary}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "profile" && profile && (
              <form onSubmit={saveProfile} style={{ padding: 14 }}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.h1}>Your profile</div>
                    <div style={styles.muted}>Saved in Forge storage (per Atlassian account).</div>
                  </div>
                  <div style={styles.miniStats}>
                    <Tag>Completeness: {completeness}%</Tag>
                  </div>
                </div>

                <div style={styles.formGrid}>
                  <div>
                    <div style={styles.label}>Skills (comma separated)</div>
                    <input
                      style={styles.input}
                      value={(profile.skills || []).join(", ")}
                      onChange={(e) =>
                        setProfile((p) => ({
                          ...p,
                          skills: e.target.value.split(",").map((x) => x.trim()).filter(Boolean),
                        }))
                      }
                      placeholder="React, Node.js, UI, SQL"
                    />
                  </div>

                  <div>
                    <div style={styles.label}>Interests (comma separated)</div>
                    <input
                      style={styles.input}
                      value={(profile.interests || []).join(", ")}
                      onChange={(e) =>
                        setProfile((p) => ({
                          ...p,
                          interests: e.target.value.split(",").map((x) => x.trim()).filter(Boolean),
                        }))
                      }
                      placeholder="AI, Automation, Platform"
                    />
                  </div>

                  <div>
                    <div style={styles.label}>Tech stack (comma separated)</div>
                    <input
                      style={styles.input}
                      value={(profile.techStack || []).join(", ")}
                      onChange={(e) =>
                        setProfile((p) => ({
                          ...p,
                          techStack: e.target.value.split(",").map((x) => x.trim()).filter(Boolean),
                        }))
                      }
                      placeholder="React, TypeScript, Node.js"
                    />
                  </div>

                  <div>
                    <div style={styles.label}>Availability</div>
                    <input
                      style={styles.input}
                      value={profile.availability || ""}
                      onChange={(e) => setProfile((p) => ({ ...p, availability: e.target.value }))}
                      placeholder="5-8 hours/week"
                    />
                  </div>

                  <div>
                    <div style={styles.label}>Timezone</div>
                    <input
                      style={styles.input}
                      value={profile.timezone || ""}
                      onChange={(e) => setProfile((p) => ({ ...p, timezone: e.target.value }))}
                      placeholder="UTC"
                    />
                  </div>

                  <div style={{ gridColumn: "1 / -1" }}>
                    <div style={styles.label}>Goals</div>
                    <textarea
                      style={styles.textarea}
                      value={profile.goals || ""}
                      onChange={(e) => setProfile((p) => ({ ...p, goals: e.target.value }))}
                      placeholder="What do you want to build or learn?"
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                  <button type="button" style={{ ...styles.btn, ...styles.btnGhost }} onClick={bootstrap}>
                    Reset
                  </button>
                  <button type="submit" style={{ ...styles.btn, ...styles.btnPrimary }}>
                    Save profile
                  </button>
                </div>
              </form>
            )}

            {tab === "inbox" && (
              <div style={{ padding: 14 }}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.h1}>Owner inbox</div>
                    <div style={styles.muted}>Requests sent to projects you own.</div>
                  </div>
                  <div style={styles.miniStats}>
                    <Tag>Incoming: {requests.incoming?.length || 0}</Tag>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                  {(requests.incoming || []).length === 0 ? (
                    <div style={styles.hero}>
                      <div style={{ fontWeight: 900 }}>No incoming requests</div>
                      <div style={styles.muted}>When someone requests to join, it appears here.</div>
                    </div>
                  ) : (
                    (requests.incoming || []).map((r) => (
                      <div key={r.id} style={styles.item}>
                        <div>
                          <div style={{ fontWeight: 900 }}>{r.projectTitle}</div>
                          <div style={styles.muted}>
                            From: {r.requesterId} • Score: {Math.round((r.score || 0) * 100)}% • Status: {r.status}
                          </div>
                          <div style={{ marginTop: 8, color: "#333" }}>{r.aiSummary}</div>
                        </div>

                        {r.status === "pending" ? (
                          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                            <button
                              style={{ ...styles.smallBtn, borderColor: "#ffd6d6" }}
                              onClick={() => respondToRequest(r.id, "rejected")}
                            >
                              Reject
                            </button>
                            <button
                              style={{ ...styles.smallBtn, borderColor: "#111" }}
                              onClick={() => respondToRequest(r.id, "accepted")}
                            >
                              Accept
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Side panel */}
          <div style={styles.side}>
            <div style={styles.card}>
              <div style={styles.cardHeader}>
                <div style={{ fontWeight: 900 }}>How MatchMaker works</div>
                <div style={styles.muted}>Your exact flow</div>
              </div>
              <div style={{ padding: 14, display: "grid", gap: 10 }}>
                <div style={styles.itemMini}>
                  <b>1) Profile</b>
                  <div style={styles.muted}>Add skills & interests.</div>
                </div>
                <div style={styles.itemMini}>
                  <b>2) Post</b>
                  <div style={styles.muted}>Publish your projects.</div>
                </div>
                <div style={styles.itemMini}>
                  <b>3) React</b>
                  <div style={styles.muted}>People like ❤️ or request to join.</div>
                </div>
                <div style={styles.itemMini}>
                  <b>4) Approval</b>
                  <div style={styles.muted}>Owner accepts → match.</div>
                </div>
              </div>
            </div>

            <div style={styles.card}>
              <div style={styles.cardHeader}>
                <div style={{ fontWeight: 900 }}>Debug</div>
                <div style={styles.muted}>Storage-backed stats</div>
              </div>
              <div style={{ padding: 14, display: "grid", gap: 8 }}>
                <div style={styles.muted}>Account data is stored per user.</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {stats ? <Tag>Skills: {stats.skillsCount}</Tag> : null}
                  {stats ? <Tag>Sent: {stats.sent}</Tag> : null}
                  {stats ? <Tag>Inbound: {stats.inbound}</Tag> : null}
                </div>
                <button style={styles.smallBtn} onClick={bootstrap}>
                  Refresh
                </button>
              </div>
            </div>
          </div>
        </div>

        <div style={{ height: 18 }} />
      </div>
    </div>
  );
}

const styles = {
  page: { minHeight: "100vh", padding: 18, display: "flex", justifyContent: "center" },
  shell: { width: "100%", maxWidth: 1100 },
  topbar: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    alignItems: "center",
    padding: 12,
    border: "1px solid #e6e6e6",
    borderRadius: 16,
    position: "sticky",
    top: 12,
    background: "#fff",
    zIndex: 5,
  },
  brand: { display: "flex", alignItems: "center", gap: 10 },
  pill: {
    border: "1px solid #e6e6e6",
    borderRadius: 999,
    padding: "8px 12px",
    background: "#fff",
    cursor: "pointer",
    fontWeight: 800,
  },
  pillActive: { borderColor: "#111" },
  grid: { marginTop: 14, display: "grid", gridTemplateColumns: "1.25fr 0.75fr", gap: 14 },
  card: { border: "1px solid #e6e6e6", borderRadius: 18, background: "#fff", overflow: "hidden" },
  bigCard: { minHeight: 540, display: "flex", flexDirection: "column", justifyContent: "space-between" },
  cardHeader: {
    padding: 14,
    borderBottom: "1px solid #f0f0f0",
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
  },
  cardBody: { padding: 14 },
  h1: { fontSize: 20, fontWeight: 900 },
  muted: { color: "#666", fontSize: 12 },
  hero: {
    border: "1px solid #efefef",
    borderRadius: 16,
    padding: 14,
    background: "linear-gradient(180deg, #fff, #fafafa)",
  },
  tags: { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 },
  tag: { fontSize: 12, padding: "6px 10px", border: "1px solid #eaeaea", borderRadius: 999, background: "#fff" },
  section: { marginTop: 12 },
  sectionTitle: { fontWeight: 900, marginBottom: 6 },
  actions: { display: "flex", gap: 10, padding: 14, borderTop: "1px solid #f0f0f0" },
  btn: {
    flex: 1,
    padding: "12px 14px",
    borderRadius: 14,
    cursor: "pointer",
    border: "1px solid #e6e6e6",
    background: "#fff",
    fontWeight: 900,
  },
  btnPrimary: { borderColor: "#111" },
  btnGhost: { background: "#fff" },
  side: { display: "grid", gap: 14 },
  item: { border: "1px solid #efefef", borderRadius: 16, padding: 12, background: "#fff" },
  itemMini: { border: "1px solid #efefef", borderRadius: 16, padding: 12, background: "#fff" },
  smallBtn: { border: "1px solid #e6e6e6", borderRadius: 12, padding: "8px 10px", background: "#fff", cursor: "pointer", fontWeight: 800 },
  formGrid: { marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 },
  label: { fontSize: 12, color: "#666", marginBottom: 6, fontWeight: 800 },
  input: { width: "100%", border: "1px solid #e6e6e6", borderRadius: 14, padding: "10px 12px", outline: "none" },
  textarea: { width: "100%", border: "1px solid #e6e6e6", borderRadius: 14, padding: "10px 12px", outline: "none", minHeight: 90, resize: "vertical" },
  miniStats: { display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" },
  error: { marginTop: 12, padding: 12, border: "1px solid #ffd6d6", borderRadius: 14, background: "#fff7f7" },
};
