import { createAuthClient } from "https://esm.sh/@neon/auth?bundle";

const AUTH_URL = "https://ep-quiet-morning-biravg2p.neonauth.c-5.ap-southeast-1.aws.neon.tech/itzkeyde/auth";
const auth = createAuthClient(AUTH_URL);
const panel = document.querySelector("#members .member-panel");
if (!panel) throw new Error("Member dashboard container is missing.");

const status = document.createElement("p");
status.className = "member-status";
status.setAttribute("role", "status");
status.setAttribute("aria-live", "polite");
const controls = document.createElement("div");
controls.className = "member-auth";
controls.innerHTML = `
  <div class="member-auth-head"><div><div class="eyebrow">SECURE MEMBER ACCESS</div><h3>Member account</h3><p class="member-muted">Sign in to access your profile and saved reading across devices.</p></div><span class="member-pill">PRIVATE</span></div>
  <form id="memberSignIn" class="member-form">
    <label>Email address<input name="email" type="email" autocomplete="username" required maxlength="254" placeholder="you@example.com"></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required minlength="8" maxlength="128" placeholder="Your password"></label>
    <button class="btn" type="submit" id="memberSignInButton">Sign in ↗</button>
  </form>
  <form id="memberSignUp" class="member-form" hidden>
    <label>Your name<input name="name" type="text" autocomplete="name" required maxlength="60" placeholder="Your name"></label>
    <label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label>
    <label>Create password<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="At least 8 characters"></label>
    <button class="btn" type="submit" id="memberSignUpButton">Create free account ↗</button>
    <p class="member-muted">We’ll send a verification email before your account becomes active.</p>
  </form>
  <div id="memberSignedIn" hidden>
    <div class="member-userline"><strong id="memberEmail"></strong><button class="save-btn" type="button" id="memberSignOut">SIGN OUT</button></div>
    <form id="memberProfile" class="member-form">
      <label>Display name<input name="displayName" maxlength="60" placeholder="Your display name"></label>
      <label>Short bio<textarea name="bio" maxlength="240" rows="2" placeholder="A little about you"></textarea></label>
      <button class="btn ghost" type="submit">Save profile</button>
    </form>
    <div class="member-cloud"><span class="eyebrow">YOUR CLOUD LIBRARY</span><strong id="memberCloudCount">0 saved items</strong><p class="member-muted">Bookmarks are attached to your account and available when you sign in on another device.</p></div>
    <form id="memberPost" class="member-form">
      <label>Community contribution<textarea name="body" maxlength="1000" rows="3" placeholder="Share a thought with the ITZKEYDE community"></textarea></label>
      <button class="btn ghost" type="submit">Submit for review</button>
      <p class="member-muted">Posts are reviewed before they appear publicly. Community guidelines apply.</p>
    </form>
    <div class="member-community"><div class="eyebrow">COMMUNITY / PUBLIC FEED</div><div id="memberCommunityFeed"><p class="member-muted">Loading approved contributions…</p></div></div>
  </div>`;
panel.append(controls, status);

const style = document.createElement("style");
style.textContent = `
.member-auth{border-top:1px solid var(--line);margin-top:24px;padding-top:22px;display:grid;gap:18px}
.member-auth-head,.member-userline{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
.member-auth h3{font-size:21px;margin:7px 0 2px}.member-muted{font-size:11px;color:#999;margin:5px 0}
.member-pill{font:9px "DM Mono";letter-spacing:.1em;border:1px solid #555;padding:7px 9px;color:var(--accent)}
.member-form{display:grid;gap:12px;border-top:1px solid #292d35;padding-top:16px}
.member-form label{display:grid;gap:7px;font:10px "DM Mono";letter-spacing:.06em;color:#aaa;text-transform:uppercase}
.member-form input,.member-form textarea{width:100%;background:#090b0f;border:1px solid #3b404b;color:#eee;padding:12px;font:12px Manrope,Arial,sans-serif;min-width:0}
.member-form input:focus,.member-form textarea:focus{outline:1px solid var(--accent);border-color:var(--accent)}
.member-status{font:10px "DM Mono";color:var(--accent);margin:15px 0 0;min-height:1.5em}
.member-cloud,.member-community{border:1px solid #30343d;background:#0c0f14;padding:16px}
.member-cloud strong{display:block;font:20px "DM Mono";margin-top:8px}
.member-community{display:grid;gap:12px}.member-feed-item{border-top:1px solid #30343d;padding:12px 0}
.member-feed-item p{font-size:12px;color:#ddd;margin:6px 0}.member-feed-item small{font:9px "DM Mono";color:#8f9299}
.member-form button:disabled{opacity:.55;cursor:wait}
`;
document.head.append(style);

const signInForm = controls.querySelector("#memberSignIn");
const signUpForm = controls.querySelector("#memberSignUp");
const authChoices = controls.querySelector("#memberAuthChoices");
const signInButton = controls.querySelector("#memberSignInButton");
const signUpButton = controls.querySelector("#memberSignUpButton");
controls.querySelector("#memberShowSignIn").addEventListener("click", () => {
  signInForm.hidden = false; signUpForm.hidden = true;
  say("Sign in with your ITZKEYDE account.");
});
controls.querySelector("#memberShowSignUp").addEventListener("click", () => {
  signInForm.hidden = true; signUpForm.hidden = false;
  say("Create a free account. Email verification is required.");
});
const signedIn = controls.querySelector("#memberSignedIn");
const emailLabel = controls.querySelector("#memberEmail");
const localKey = "itzkeyde-local-saves-v1";
let currentUser = null, cloudKeys = new Set();

function say(message) { status.textContent = message; }
function localSaves() { try { return JSON.parse(localStorage.getItem(localKey) || "[]"); } catch { return []; } }
function itemKey(title) { return "saved:" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100); }
async function token() {
  const result = await auth.getSession();
  if (result?.error) throw new Error(result.error.message || "Could not verify your sign-in session. Please sign in again.");
  const jwt = result?.data?.session?.token;
  if (!jwt) throw new Error("Your session token is unavailable. Please sign in again.");
  return jwt;
}
async function api(action, payload = {}, method = "POST") {
  const jwt = await token();
  const response = await fetch("/api/member", {
    method,
    headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify({ action, ...payload })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Member service is temporarily unavailable.");
  return data;
}
function setSignedIn(user) {
  currentUser = user;
  signInForm.hidden = !!user || !signUpForm.hidden;
  signUpForm.hidden = !!user || signUpForm.hidden;
  authChoices.hidden = !!user;
  signedIn.hidden = !user;
  emailLabel.textContent = user?.email || "Signed in";
  if (user) say("Signed in. Your private member space is ready.");
}
function renderCommunity(posts) {
  const feed = controls.querySelector("#memberCommunityFeed");
  feed.replaceChildren();
  if (!posts?.length) {
    const empty = document.createElement("p");
    empty.className = "member-muted";
    empty.textContent = "No approved contributions yet. Be among the first to share a thoughtful idea.";
    feed.append(empty);
    return;
  }
  posts.forEach(post => {
    const item = document.createElement("article");
    item.className = "member-feed-item";
    const author = document.createElement("small");
    author.textContent = post.display_name || "ITZKEYDE member";
    const body = document.createElement("p");
    body.textContent = post.body || "";
    const date = document.createElement("small");
    date.textContent = post.created_at ? new Date(post.created_at).toLocaleDateString() : "";
    item.append(author, body, date);
    feed.append(item);
  });
}
async function refresh() {
  try {
    const result = await auth.getSession();
    const user = result?.data?.user || result?.data?.session?.user || null;
    if (!user) { setSignedIn(null); return; }
    await token();
    setSignedIn(user);
    const data = await api(null, {}, "GET");
    cloudKeys = new Set((data.bookmarks || []).map(x => x.item_key));
    if (data.profile) {
      controls.querySelector('[name="displayName"]').value = data.profile.display_name || "";
      controls.querySelector('[name="bio"]').value = data.profile.bio || "";
    }
    const cloud = (data.bookmarks || []).map(x => x.title);
    const local = localSaves();
    if (!cloud.length && local.length) {
      for (const title of local) {
        const key = itemKey(title);
        await api("bookmark", { itemKey: key, title, href: "/#publications" });
        cloudKeys.add(key);
      }
    } else if (cloud.length) {
      const merged = [...new Set([...cloud, ...local])];
      for (const title of merged) {
        const key = itemKey(title);
        if (!cloudKeys.has(key)) {
          await api("bookmark", { itemKey: key, title, href: "/#publications" });
          cloudKeys.add(key);
        }
      }
      localStorage.setItem(localKey, JSON.stringify(merged));
      if (typeof window.renderSaves === "function") window.renderSaves();
    }
    controls.querySelector("#memberCloudCount").textContent = cloudKeys.size + " saved " + (cloudKeys.size === 1 ? "item" : "items");
    document.querySelectorAll("[data-save]").forEach(button => {
      const saved = cloudKeys.has(itemKey(button.dataset.save));
      button.classList.toggle("saved", saved);
      button.textContent = saved ? "✓ Saved" : "＋ Save";
    });
    renderCommunity(data.community || []);
    const stats = panel.querySelectorAll(".member-stat");
    if (stats[0]) { stats[0].querySelector("strong").textContent = cloudKeys.size; stats[0].querySelector("span").textContent = "Cloud bookmarks"; }
    if (stats[2]) { stats[2].querySelector("strong").textContent = "SYNCED"; stats[2].querySelector("span").textContent = "Storage mode"; }
    say("Your profile, cloud bookmarks and community feed are loaded.");
  } catch (error) {
    setSignedIn(null);
    say(error.message || "Member sign-in is not available right now.");
  }
}
signInForm.addEventListener("submit", async event => {
  event.preventDefault();
  signInButton.disabled = true;
  signInButton.textContent = "Signing in…";
  say("Checking your secure account…");
  try {
    const values = new FormData(signInForm);
    const result = await auth.signIn.email({ email: String(values.get("email")).trim(), password: String(values.get("password")) });
    if (result?.error) throw new Error(result.error.message || "Sign-in failed. Check your email and password.");
    await refresh();
  } catch (error) { say(error.message || "Sign-in failed."); }
  finally { signInButton.disabled = false; signInButton.textContent = "Sign in ↗"; }
});
signUpForm.addEventListener("submit", async event => {
  event.preventDefault();
  signUpButton.disabled = true;
  signUpButton.textContent = "Creating account…";
  say("Creating your secure account…");
  try {
    const values = new FormData(signUpForm);
    const result = await auth.signUp.email({
      name: String(values.get("name")).trim(),
      email: String(values.get("email")).trim(),
      password: String(values.get("password"))
    });
    if (result?.error) throw new Error(result.error.message || "Account creation failed. Please try again.");
    signUpForm.reset();
    signUpForm.hidden = true;
    signInForm.hidden = false;
    say("Account created. Check your inbox for the ITZKEYDE verification email, verify your address, then sign in.");
  } catch (error) {
    say(error.message || "Could not create your account. Please try again.");
  } finally {
    signUpButton.disabled = false;
    signUpButton.textContent = "Create free account ↗";
  }
});
controls.querySelector("#memberSignOut").addEventListener("click", async () => {
  try { await auth.signOut(); cloudKeys.clear(); setSignedIn(null); say("You have signed out."); }
  catch (error) { say(error.message || "Could not sign out."); }
});
controls.querySelector("#memberProfile").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    const form = new FormData(event.currentTarget);
    await api("profile", { displayName: String(form.get("displayName") || ""), bio: String(form.get("bio") || "") });
    say("Profile saved securely.");
  } catch (error) { say(error.message); }
});
controls.querySelector("#memberPost").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const body = String(new FormData(form).get("body") || "").trim();
  if (!body) return say("Write a short contribution first.");
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const result = await api("post", { body });
    form.reset();
    say(result.message || "Your contribution was submitted for review.");
  } catch (error) { say(error.message); }
  finally { button.disabled = false; }
});
document.addEventListener("click", event => {
  const button = event.target.closest("[data-save]");
  if (!button || !currentUser) return;
  queueMicrotask(async () => {
    try {
      const title = button.dataset.save;
      const key = itemKey(title);
      const isSaved = localSaves().includes(title);
      if (isSaved) {
        await api("bookmark", { itemKey: key, title, href: "/#publications" });
        cloudKeys.add(key);
      } else {
        await api("removeBookmark", { itemKey: key });
        cloudKeys.delete(key);
      }
      controls.querySelector("#memberCloudCount").textContent = cloudKeys.size + " saved " + (cloudKeys.size === 1 ? "item" : "items");
      say(isSaved ? "Saved to your ITZKEYDE account." : "Removed from your account.");
    } catch (error) { say(error.message); }
  });
}, true);

const localNotice = panel.querySelector(".notice");
if (localNotice) localNotice.textContent = "Saved items remain available locally when signed out. Sign in to sync bookmarks, manage your profile and contribute to the moderated community.";
const oldIntro = panel.querySelector("p[style]");
if (oldIntro) oldIntro.textContent = "Your saved reading is stored in this browser until you sign in. Member accounts add secure cloud sync and community participation.";
refresh();
