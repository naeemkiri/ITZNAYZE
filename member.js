import { createAuthClient } from "https://esm.sh/@neon/auth?bundle";
const AUTH_URL = "https://ep-quiet-morning-biravg2p.neonauth.c-5.ap-southeast-1.aws.neon.tech/itzkeyde/auth";
const auth = createAuthClient(AUTH_URL);
const panel = document.querySelector("#members .member-panel");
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
  <div id="memberSignedIn" hidden>
    <div class="member-userline"><strong id="memberEmail"></strong><button class="save-btn" type="button" id="memberSignOut">SIGN OUT</button></div>
    <form id="memberProfile" class="member-form">
      <label>Display name<input name="displayName" maxlength="60" placeholder="Your display name"></label>
      <label>Short bio<textarea name="bio" maxlength="240" rows="2" placeholder="A little about you"></textarea></label>
      <button class="btn ghost" type="submit">Save profile</button>
    </form>
    <form id="memberPost" class="member-form">
      <label>Community contribution<textarea name="body" maxlength="1000" rows="3" placeholder="Share a thought with the ITZKEYDE community"></textarea></label>
      <button class="btn ghost" type="submit">Submit for review</button>
      <p class="member-muted">Posts are reviewed before they appear publicly. Community guidelines apply.</p>
    </form>
  </div>`;
panel.append(controls, status);
const signInForm=controls.querySelector("#memberSignIn");
const signInButton=controls.querySelector("#memberSignInButton");
const signedIn=controls.querySelector("#memberSignedIn");
const emailLabel=controls.querySelector("#memberEmail");
const localKey="itzkeyde-local-saves-v1";
let currentUser=null, accessToken=null, cloudKeys=new Set();
function say(message){status.textContent=message}
function localSaves(){try{return JSON.parse(localStorage.getItem(localKey)||"[]")}catch{return []}}
function itemKey(title){return "saved:"+title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,100)}
async function token(){const result=await auth.token();if(result?.error||!result?.data?.token)throw new Error("Could not verify your sign-in session. Please sign in again.");accessToken=result.data.token;return accessToken}
async function api(action, body={}){const jwt=await token();const response=await fetch("/api/member",{method:body.method||"POST",headers:{Authorization:"Bearer "+jwt,"Content-Type":"application/json"},body:body.method==="GET"?undefined:JSON.stringify({action,...body})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Member service is temporarily unavailable.");return data}
function setSignedIn(user){currentUser=user;signInForm.hidden=!!user;signedIn.hidden=!user;emailLabel.textContent=user?.email||"Signed in";if(user)say("Signed in. Your private member space is ready.");}
async function refresh(){try{const result=await auth.getSession();const user=result?.data?.user||result?.data?.session?.user||null;if(!user){setSignedIn(null);return;}await token();setSignedIn(user);const data=await api(null,{method:"GET"});cloudKeys=new Set((data.bookmarks||[]).map(x=>x.item_key));if(data.profile){controls.querySelector('[name="displayName"]').value=data.profile.display_name||"";controls.querySelector('[name="bio"]').value=data.profile.bio||"";}const cloud=(data.bookmarks||[]).map(x=>x.title);const local=localSaves();if(!cloud.length&&local.length){for(const title of local){const key=itemKey(title);await api("bookmark",{itemKey:key,title,href:"/#publications"});cloudKeys.add(key);}}else if(cloud.length){const merged=[...new Set([...cloud,...local])];for(const title of merged){const key=itemKey(title);if(!cloudKeys.has(key)){await api("bookmark",{itemKey:key,title,href:"/#publications"});cloudKeys.add(key);}}localStorage.setItem(localKey,JSON.stringify(merged));if(typeof window.renderSaves==="function")window.renderSaves();}document.querySelectorAll("[data-save]").forEach(b=>{const yes=cloudKeys.has(itemKey(b.dataset.save));b.classList.toggle("saved",yes);b.textContent=yes?"✓ Saved":"＋ Save";});say("Your profile and saved reading have been loaded.");}catch(error){setSignedIn(null);say(error.message||"Member sign-in is not available right now.");}}
signInForm.addEventListener("submit",async event=>{event.preventDefault();signInButton.disabled=true;signInButton.textContent="Signing in…";say("Checking your secure account…");try{const values=new FormData(signInForm);const result=await auth.signIn.email({email:String(values.get("email")).trim(),password:String(values.get("password"))});if(result?.error)throw new Error(result.error.message||"Sign-in failed. Check your email and password.");await refresh();}catch(error){say(error.message||"Sign-in failed.");}finally{signInButton.disabled=false;signInButton.textContent="Sign in ↗";}});
controls.querySelector("#memberSignOut").addEventListener("click",async()=>{try{await auth.signOut();accessToken=null;cloudKeys.clear();setSignedIn(null);say("You have signed out.");}catch(error){say(error.message||"Could not sign out.");}});
controls.querySelector("#memberProfile").addEventListener("submit",async event=>{event.preventDefault();try{const form=new FormData(event.currentTarget);await api("profile",{displayName:String(form.get("displayName")||""),bio:String(form.get("bio")||"")});say("Profile saved securely.");}catch(error){say(error.message);}});
controls.querySelector("#memberPost").addEventListener("submit",async event=>{event.preventDefault();const form=event.currentTarget;const body=String(new FormData(form).get("body")||"").trim();if(!body)return say("Write a short contribution first.");try{const result=await api("post",{body});form.reset();say(result.message||"Your contribution was submitted for review.");}catch(error){say(error.message);}});
document.addEventListener("click",event=>{const button=event.target.closest("[data-save]");if(!button||!currentUser)return;const title=button.dataset.save;queueMicrotask(async()=>{try{const exists=localSaves().includes(title);const key=itemKey(title);if(exists){await api("bookmark",{itemKey:key,title,href:"/#publications"});cloudKeys.add(key);say("Saved to your ITZKEYDE account.");}else{await api("removeBookmark",{itemKey:key});cloudKeys.delete(key);say("Removed from your account.");}}catch(error){say(error.message);}});},true);
const localNotice=panel.querySelector(".notice");if(localNotice)localNotice.textContent="Your saved items remain available locally when signed out. Sign in to sync reading across devices. Community submissions are held for review before publication.";
const oldIntro=panel.querySelector("p[style]");if(oldIntro)oldIntro.textContent="Sign in to sync your saved reading, manage your member profile and contribute to the community.";
refresh();
