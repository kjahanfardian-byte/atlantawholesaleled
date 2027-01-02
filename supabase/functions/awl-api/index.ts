import { createClient } from "npm:@supabase/supabase-js@2";
import PostalMime from "npm:postal-mime@2.3.2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const FN_URL = "https://byqzgilixiyvcxcszjrv.supabase.co/functions/v1/awl-api";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

async function settings(keys?: string[]) {
  let q = db.from("awl_settings").select("key,value");
  if (keys) q = q.in("key", keys);
  const { data, error } = await q;
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value ?? ""]));
}

async function issueToken(email: string) {
  const { session_secret } = await settings(["session_secret"]);
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const payload = b64url(enc.encode(JSON.stringify({ email, exp })));
  return `${payload}.${await hmac(session_secret, payload)}`;
}

async function requireAuth(token?: string) {
  if (!token || !token.includes(".")) throw new Error("Not signed in");
  const [payload, sig] = token.split(".");
  const { session_secret } = await settings(["session_secret"]);
  if (sig !== (await hmac(session_secret, payload))) throw new Error("Session invalid");
  const data = JSON.parse(fromB64url(payload));
  if (Date.now() > data.exp) throw new Error("Session expired, sign in again");
  return data.email as string;
}

async function geocode(address: string) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(address)}`;
  const r = await fetch(url, { headers: { "User-Agent": "AtlantaWholesaleLED-HitMap/1.0 (patrick@atlantawholesaleled.com)" } });
  if (!r.ok) return null;
  const [hit] = await r.json();
  if (!hit) return null;
  const a = hit.address ?? {};
  return {
    lat: parseFloat(hit.lat), lng: parseFloat(hit.lon),
    city: a.city || a.town || a.village || a.suburb || null,
    county: (a.county || "").replace(/ County$/i, "") || null,
    zip: a.postcode || null,
  };
}

const render = (tpl: string, p: any) =>
  tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => (p[k] ?? ({ business: p.name, company: p.name, first_name: (p.contact_name || "").split(" ")[0] } as any)[k] ?? ""));

async function verifySvix(secret: string, headers: Headers, body: string) {
  const id = headers.get("svix-id"), ts = headers.get("svix-timestamp"), sigs = headers.get("svix-signature");
  if (!id || !ts || !sigs) return false;
  const keyBytes = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${ts}.${body}`)))));
  return sigs.split(" ").some(s => s.split(",")[1] === sig);
}

async function sendOne(resendKey: string, from: string, replyTo: string, p: any, subject: string, body: string, attachment: any, headers?: Record<string, string>) {
  const payload: any = {
    from, to: [p.email], reply_to: replyTo,
    subject: render(subject, p),
    text: render(body, p),
  };
  if (headers) payload.headers = headers;
  if (attachment) payload.attachments = [attachment];
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out?.message || `Resend error ${r.status}`);
  return out.id as string;
}

/* ---- domains: shared platforms (Facebook etc.) are never a company's own domain ---- */
const PLATFORMS = new Set(["facebook.com", "m.facebook.com", "business.facebook.com", "web.facebook.com", "fb.com", "instagram.com", "linktr.ee", "sites.google.com", "google.com", "maps.google.com", "g.page", "business.site", "yelp.com", "square.site", "squareup.com", "wix.com", "wixsite.com", "godaddysites.com", "weebly.com", "wordpress.com", "blogspot.com", "linkedin.com", "twitter.com", "x.com", "youtube.com", "tiktok.com", "nextdoor.com", "bbb.org", "yellowpages.com", "mapquest.com", "apartments.com", "zillow.com", "realtor.com", "homes.com", "rent.com", "apartmentguide.com", "myshopify.com", "carrd.co", "about.me", "bit.ly"]);
const siteDomain = (u?: string | null) => { const d = String(u || "").trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/[\/?#:].*$/, "").toLowerCase(); return d || null; };
const LOCAL_MAX_EMPLOYEES = 200; // bigger than this = not the people running one location

const APOLLO_TITLES = ["owner", "president", "ceo", "founder", "co-founder", "principal", "general manager", "operations manager", "director of operations", "purchasing manager", "purchasing", "procurement", "project manager", "facilities manager", "property manager", "vice president", "managing partner"];
async function apollo(path: string, key: string, body: any) {
  const r = await fetch("https://api.apollo.io/api/v1/" + path, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "Cache-Control": "no-cache" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || d?.message || `Apollo error ${r.status}`);
  return d;
}
/* find the best decision-maker at a domain and reveal their email (Apollo api_search returns obfuscated names; people/match reveals) */
async function apolloContact(key: string, domain: string) {
  const ps = await apollo("mixed_people/api_search", key, { q_organization_domains_list: [domain], person_titles: APOLLO_TITLES, per_page: 5, page: 1 });
  const people: any[] = ps?.people ?? [];
  if (!people.length) return null;
  const rank = (t: string) => { const i = APOLLO_TITLES.findIndex(x => (t || "").toLowerCase().includes(x)); return i < 0 ? 99 : i; };
  people.sort((a, b) => rank(a.title) - rank(b.title));
  const reveal = async (person: any) => {
    try {
      const m = await apollo("people/match", key, { id: person.id, reveal_personal_emails: false });
      const r = m?.person; if (!r) return null;
      const phone = (r.phone_numbers || []).find((x: any) => x?.sanitized_number)?.sanitized_number || null;
      return { apollo_id: r.id || person.id, name: [r.first_name, r.last_name].filter(Boolean).join(" ") || person.first_name, title: r.title || person.title || null, email: r.email && !/not_unlocked|@example/.test(r.email) ? r.email : null, phone, linkedin: r.linkedin_url || person.linkedin_url || null, employees: r.organization?.estimated_num_employees || null, org_phone: r.organization?.phone || r.organization?.sanitized_phone || null };
    } catch { return null; }
  };
  const best = await reveal(people[0]);
  if (!best) return null;
  if ((best.employees || 0) > LOCAL_MAX_EMPLOYEES) return { corporate: true, employees: best.employees };
  const others: any[] = [];
  for (const o of people.slice(1, 3)) { const x = await reveal(o); if (x) others.push(x); }
  return { ...best, others };
}

/* ---- people roster: upsert one contact, merging sources and recomputing certainty ---- */
const GENERIC_RE = /^(info|sales|office|contact|hello|service|admin|orders|support|customerservice|billing|accounting|hr|jobs|careers|marketing|leasing|team|mail|help)@/i;
async function upsertContact(prospectId: string, c: { name?: string | null; title?: string | null; email?: string | null; phone?: string | null; linkedin?: string | null; source: string; confidence?: number | null; is_primary?: boolean; apollo_id?: string | null }) {
  const email = (c.email || "").toLowerCase() || null;
  let existing: any = null;
  if (email) { const { data } = await db.from("awl_contacts").select("*").eq("prospect_id", prospectId).ilike("email", email).maybeSingle(); existing = data; }
  if (!existing && c.name) { const { data } = await db.from("awl_contacts").select("*").eq("prospect_id", prospectId).ilike("name", c.name).maybeSingle(); existing = data; }
  const sources = Array.from(new Set([...(existing?.sources || []), c.source]));
  const certainty = existing?.verified ? "verified" : sources.length > 1 && (c.name || existing?.name) ? "corroborated" : (c.name || existing?.name) ? "single" : email && GENERIC_RE.test(email) ? "generic" : "unlabeled";
  const row: any = { prospect_id: prospectId, name: c.name || existing?.name || null, title: c.title || existing?.title || null, email: email || existing?.email || null, phone: c.phone || existing?.phone || null, linkedin: c.linkedin || existing?.linkedin || null, sources, confidence: c.confidence ?? existing?.confidence ?? null, certainty, apollo_id: c.apollo_id || existing?.apollo_id || null, updated_at: new Date().toISOString() };
  if (c.is_primary) row.is_primary = true;
  if (existing) { await db.from("awl_contacts").update(row).eq("id", existing.id); return existing.id; }
  const { data } = await db.from("awl_contacts").insert(row).select("id").single(); return data?.id;
}
async function setPrimary(prospectId: string, contactId: string) {
  await db.from("awl_contacts").update({ is_primary: false }).eq("prospect_id", prospectId);
  const { data } = await db.from("awl_contacts").update({ is_primary: true }).eq("id", contactId).select().single();
  if (data) await db.from("awl_prospects").update({ email: data.email, contact_name: data.name, contact_title: data.title, contact_phone: data.phone, linkedin: data.linkedin, updated_at: new Date().toISOString() }).eq("id", prospectId);
  return data;
}

/* is this row one location of a big chain? (flag set hourly by awl_mark_chains, re-checked live here) */
async function isChain(p: any, dom: string | null) {
  if (p.chain || (p.employees || 0) > 1000) return true;
  if (!dom || PLATFORMS.has(dom)) return false;
  const { count } = await db.from("awl_prospects").select("id", { count: "exact", head: true }).eq("site_domain", dom);
  return (count ?? 0) >= 6;
}
const CHAIN_NOTE = "Chain location: the people on the corporate website don't run this store. Call the store and ask for the owner or manager, then add them with + Add person.";

/* ---- shared enrichment: Google details -> website scan -> Hunter -> Apollo ---- */
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BAD = /(\.png|\.jpg|\.gif|\.svg|\.webp|sentry|wixpress|example\.|@2x|noreply|no-reply|godaddy|squarespace|wordpress|domain\.com)/i;
async function grab(url: string) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; AWL-HitMap/1.0)" }, redirect: "follow" });
    clearTimeout(t);
    if (!r.ok) return "";
    return (await r.text()).slice(0, 120000);
  } catch { return ""; }
}
async function enrichOne(p: any, keys: any, opts: { use_hunter: boolean; use_apollo: boolean; force_apollo?: boolean }) {
  const upd: any = {}; const found = new Set<string>(); let note = ""; let gerr = "";
  if (keys.google_places_key && p.place_id && (!p.phone || !p.website)) {
    const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(p.place_id)}?fields=nationalPhoneNumber,websiteUri`, { headers: { "X-Goog-Api-Key": keys.google_places_key, "X-Goog-FieldMask": "nationalPhoneNumber,websiteUri" } });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      if (d.nationalPhoneNumber && !p.phone) upd.phone = d.nationalPhoneNumber;
      if (d.websiteUri && !p.website) upd.website = d.websiteUri.replace(/\?.*$/, "");
    } else gerr = d?.error?.message || `Google error ${r.status}`;
  }
  const site = upd.website || p.website;
  const dom = siteDomain(site);
  upd.site_domain = dom;
  const platform = !!dom && PLATFORMS.has(dom);
  const chain = await isChain(p, dom);
  let source = "";
  if (chain) {
    upd.chain = true;
    if (!(p.notes || "").includes("Chain location")) note = CHAIN_NOTE;
  }
  if (site && !p.email && !chain) {
    const base = /^https?:/.test(site) ? site : "https://" + site;
    const origin = new URL(base).origin;
    const host = new URL(base).hostname.replace(/^www\./, "");
    const harvest = (html: string) => {
      let decoded = html.replace(/&#64;/g, "@").replace(/&#46;/g, ".").replace(/\s*\[at\]\s*/gi, "@").replace(/\s*\(at\)\s*/gi, "@").replace(/\s*\[dot\]\s*/gi, ".").replace(/%40/g, "@");
      decoded = decoded.replace(/data-cfemail="([0-9a-f]+)"/gi, (_m, hex) => { try { const k = parseInt(hex.slice(0, 2), 16); let out = ""; for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ k); return " " + out + " "; } catch { return ""; } });
      (decoded.match(EMAIL_RE) || []).forEach(e => { const x = e.toLowerCase().replace(/^[^a-z0-9]+/, ""); if (!BAD.test(x) && !/\.(js|css|html|php)$/.test(x) && !/@(facebook|fb|instagram|meta|google|yelp|wix|weebly|linktr)\./.test(x)) found.add(x); });
    };
    const home = await grab(base);
    if (home) {
      harvest(home);
      if (!found.size && !platform) {
        const links = new Set<string>();
        const re = /href=["']([^"'#?]+)["'][^>]*>([^<]{0,80})/gi; let m: RegExpExecArray | null;
        while ((m = re.exec(home)) && links.size < 6) {
          const href = m[1], text = m[2].toLowerCase();
          if (/contact|quote|estimate|about|privacy|terms|team|staff/i.test(href + " " + text)) {
            try { const u = new URL(href, base); if (u.hostname.replace(/^www\./, "") === host) links.add(u.href.replace(/\/$/, "")); } catch {}
          }
        }
        [origin + "/contact", origin + "/contact-us", origin + "/privacy-policy"].forEach(u => links.add(u));
        for (const u of links) { const h = await grab(u); if (h) harvest(h); if (found.size) break; }
      }
    }
    if (found.size) {
      const list = [...found];
      const score = (e: string) => (e.endsWith("@" + host) ? 10 : 0) + (/^(info|sales|office|contact|hello|service|admin|quotes|estimates)@/.test(e) ? 5 : 0) - (/(privacy|abuse|dmca|press|jobs|careers|hr|webmaster|support)@/.test(e) ? 8 : 0) - (/@(gmail|yahoo|hotmail|outlook|aol)\./.test(e) && !e.endsWith("@" + host) ? 1 : 0);
      list.sort((a, b) => score(b) - score(a));
      upd.email = list[0]; source = "website";
      if (list.length > 1) note = [note, "Other emails found on site: " + list.slice(1, 5).join(", ")].filter(Boolean).join("\n");
      for (const e of list.slice(0, 5)) await upsertContact(p.id, { email: e, source: "website", is_primary: e === list[0] && !p.contact_name });
    }
  }
  if (!upd.email && !p.email && site && !chain && !platform && opts.use_hunter && keys.hunter_api_key) {
    try {
      const host = dom!;
      const hr = await fetch(`https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(host)}&limit=10&api_key=${keys.hunter_api_key}`);
      const hd = await hr.json().catch(() => ({}));
      const emails: any[] = hd?.data?.emails ?? [];
      if (emails.length) {
        emails.sort((a, b) => (b.confidence || 0) - (a.confidence || 0) + ((b.type === "generic" ? 5 : 0) - (a.type === "generic" ? 5 : 0)));
        const best = emails[0];
        upd.email = best.value; source = `hunter (${best.confidence}% confidence)`;
        const others = emails.slice(1, 5).map((e: any) => e.value + (e.first_name ? ` (${e.first_name} ${e.last_name || ""}, ${e.position || ""})`.replace(/,\s*\)/, ")") : "")).join(", ");
        if (others) note = [note, "Hunter also lists: " + others].filter(Boolean).join("\n");
        for (const e of emails.slice(0, 6)) await upsertContact(p.id, { email: e.value, name: [e.first_name, e.last_name].filter(Boolean).join(" ") || null, title: e.position || null, linkedin: e.linkedin || null, source: "hunter", confidence: e.confidence || null, is_primary: e === best });
      } else if (hd?.errors?.length) { note = [note, "Hunter: " + hd.errors[0].details].filter(Boolean).join("\n"); }
    } catch {}
  }
  let apolloNote = "";
  if (chain && opts.force_apollo) apolloNote = "Skipped Apollo: this is one location of a chain, so Apollo would only return corporate staff.";
  if (!chain && (!p.contact_name || opts.force_apollo) && opts.use_apollo && keys.apollo_api_key) {
    try {
      let host = dom && !platform ? dom : "";
      if (!host) {
        // no website of its own: ask Apollo for the company by name and city, small companies only
        const cs = await apollo("mixed_companies/search", keys.apollo_api_key, { q_organization_name: p.name, organization_locations: [[p.city, "Georgia", "United States"].filter(Boolean).join(", ")], per_page: 5, page: 1 }).catch(() => null);
        const org = (cs?.organizations ?? cs?.accounts ?? []).find((o: any) => o.primary_domain && !PLATFORMS.has(String(o.primary_domain).toLowerCase()) && (o.estimated_num_employees || 0) <= LOCAL_MAX_EMPLOYEES);
        if (org) { host = org.primary_domain; if (!platform) upd.website = org.website_url || ("https://" + org.primary_domain); if (!p.phone && (org.phone || org.sanitized_phone)) upd.phone = org.phone || org.sanitized_phone; apolloNote = "Apollo matched the company by name: " + host; }
        else apolloNote = platform ? "Website is a " + dom + " page and Apollo has no small company by that name" : "No website on record and Apollo has no small company by that name";
      }
      const c: any = host ? await apolloContact(keys.apollo_api_key, host) : null;
      if (!c && host) apolloNote = apolloNote || "Apollo has no people listed for " + host;
      if (c?.corporate) { upd.chain = true; upd.employees = c.employees; apolloNote = `Apollo shows ${c.employees} employees at ${host}, so its people are corporate, not this location. Call the store instead.`; }
      else if (c) {
        upd.contact_name = c.name; upd.contact_title = c.title; upd.linkedin = c.linkedin;
        await upsertContact(p.id, { name: c.name, title: c.title, email: c.email, phone: c.phone, linkedin: c.linkedin, source: "apollo", is_primary: !!c.email, apollo_id: c.apollo_id });
        for (const o of c.others || []) await upsertContact(p.id, { name: o.name, title: o.title, email: o.email, phone: o.phone, linkedin: o.linkedin, source: "apollo", apollo_id: o.apollo_id });
        if (c.employees) upd.employees = c.employees;
        if (c.phone) upd.contact_phone = c.phone;
        if (!p.phone && !upd.phone && c.org_phone) upd.phone = c.org_phone;
        const generic = (e: string) => /^(info|sales|office|contact|hello|service|admin|orders|customerservice|support)@/.test(e || "");
        if (c.email && (!(upd.email || p.email) || generic(upd.email || p.email))) {
          if (upd.email || p.email) note = [note, "Generic email kept in notes: " + (upd.email || p.email)].filter(Boolean).join("\n");
          upd.email = c.email; source = "apollo (" + [c.name, c.title].filter(Boolean).join(", ") + ")";
        } else if (c.email) { note = [note, "Apollo contact: " + c.name + (c.title ? ", " + c.title : "") + " <" + c.email + ">"].filter(Boolean).join("\n"); }
        else { note = [note, "Apollo found " + c.name + (c.title ? " (" + c.title + ")" : "") + " but no email unlocked"].filter(Boolean).join("\n"); }
      }
    } catch (e) { apolloNote = "Apollo: " + String((e as any)?.message || e); }
  }
  if (apolloNote) note = [note, apolloNote].filter(Boolean).join("\n");
  if (source) note = [note, "Email source: " + source].filter(Boolean).join("\n");
  if (note) upd.notes = [p.notes, note].filter(Boolean).join("\n");
  const gotEmail = !!(upd.email || p.email);
  upd.enrich_status = gotEmail ? "done" : (chain ? "chain" : site ? "no_email" : "no_site");
  upd.enrich_attempts = (p.enrich_attempts || 0) + 1;
  upd.enriched_at = new Date().toISOString();
  upd.enrich_note = gerr || (gotEmail ? "" : chain ? "Chain location; call the store" : (site ? "No public email found" : "No website on record"));
  upd.updated_at = new Date().toISOString();
  await db.from("awl_prospects").update(upd).eq("id", p.id);
  return { id: p.id, name: p.name, ...upd, ok: true, google_error: gerr || undefined, apollo_note: apolloNote || undefined };
}
async function enrichKeys() { return await settings(["google_places_key", "hunter_api_key", "apollo_api_key", "auto_enrich"]); }

/* pull every phone number out of an Apollo payload, whatever its exact shape */
function collectPhones(x: any, out: any[] = []) {
  if (!x || typeof x !== "object") return out;
  if (Array.isArray(x)) { x.forEach(v => collectPhones(v, out)); return out; }
  if (x.sanitized_number || x.raw_number) out.push({ n: x.sanitized_number || x.raw_number, type: String(x.type_cd || x.type || "").toLowerCase(), status: x.status_cd || x.status || "" });
  for (const k of Object.keys(x)) if (typeof x[k] === "object") collectPhones(x[k], out);
  return out;
}
const fmtPhone = (n: string) => { const d = String(n).replace(/\D/g, ""); const t = d.length === 11 && d[0] === "1" ? d.slice(1) : d; return t.length === 10 ? `(${t.slice(0, 3)}) ${t.slice(3, 6)}-${t.slice(6)}` : n; };
function bestPhone(list: any[]) {
  const rank = (p: any) => (/mobile/.test(p.type) ? 0 : /direct|work_direct/.test(p.type) ? 1 : 2) + (/invalid|bad/.test(String(p.status)) ? 10 : 0);
  const uniq = [...new Map(list.map(p => [String(p.n).replace(/\D/g, ""), p])).values()].sort((a, b) => rank(a) - rank(b));
  return uniq;
}
async function savePhones(cid: string, list: any[]) {
  const { data: c } = await db.from("awl_contacts").select("*").eq("id", cid).maybeSingle();
  if (!c) return null;
  const phones = bestPhone(list);
  const upd: any = { phone_status: phones.length ? "found" : "none", updated_at: new Date().toISOString() };
  if (phones.length) {
    upd.phone = fmtPhone(phones[0].n); upd.phone_revealed_at = new Date().toISOString();
    const label = (p: any) => fmtPhone(p.n) + (p.type ? " (" + p.type.replace(/_/g, " ") + ")" : "");
    upd.notes = [c.notes, "Apollo phone: " + phones.slice(0, 3).map(label).join(", ")].filter(Boolean).join("\n");
  }
  await db.from("awl_contacts").update(upd).eq("id", cid);
  if (phones.length && c.is_primary) await db.from("awl_prospects").update({ contact_phone: upd.phone, updated_at: new Date().toISOString() }).eq("id", c.prospect_id);
  return upd;
}

/* one Google text search over a rectangle; up to 3 pages; returns normalized rows */
async function googleSearchCell(key: string, query: string, category: string, b: { south: number; north: number; west: number; east: number }, pages = 3) {
  const req: any = { textQuery: query, pageSize: 20, locationRestriction: { rectangle: { low: { latitude: b.south, longitude: b.west }, high: { latitude: b.north, longitude: b.east } } } };
  const found: any[] = []; let token: string | undefined; let page = 0; let requests = 0;
  do {
    const r = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.addressComponents,places.businessStatus,nextPageToken" }, body: JSON.stringify(token ? { ...req, pageToken: token } : req) });
    requests++;
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message || `Google error ${r.status}`);
    for (const pl of d.places ?? []) {
      if (pl.businessStatus && pl.businessStatus !== "OPERATIONAL") continue;
      const comp = (type: string) => (pl.addressComponents ?? []).find((c: any) => (c.types ?? []).includes(type));
      const num = comp("street_number")?.longText, route = comp("route")?.longText;
      const county = (comp("administrative_area_level_2")?.longText || "").replace(/ County$/i, "");
      found.push({ name: pl.displayName?.text || "Unknown", category, place_id: pl.id, address: [num, route].filter(Boolean).join(" ") || (pl.formattedAddress || "").split(",")[0] || null, city: comp("locality")?.longText || comp("sublocality")?.longText || null, county: county || null, state: comp("administrative_area_level_1")?.shortText || "GA", zip: comp("postal_code")?.longText || null, lat: pl.location?.latitude, lng: pl.location?.longitude, phone: pl.nationalPhoneNumber || null, website: pl.websiteUri ? pl.websiteUri.replace(/\?.*$/, "") : null, source: "google" });
    }
    token = d.nextPageToken; page++;
  } while (token && page < pages);
  return { found, requests };
}

/* Google "primary type" names that say nothing about what the business does */
const GENERIC_TYPE = /^(services?|business(es)?|store|shop|company|corporation|corporate office|establishment|point of interest|office|organization|building|contractor)$/i;

/* Pawn shops tab: search boxes around each town; results are kept only if their address is in that town */
const PAWN_AREAS: Record<string, { south: number; north: number; west: number; east: number; zips: string[] }> = {
  Tucker: { south: 33.79, north: 33.91, west: -84.29, east: -84.14, zips: ["30084", "30085", "30086"] },
  Covington: { south: 33.53, north: 33.66, west: -83.95, east: -83.77, zips: ["30014", "30015", "30016"] },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // Apollo phone-reveal webhook: ?hook=apollo_phone&k=<inbound_secret>&cid=<contact id>
    const url = new URL(req.url);
    if (url.searchParams.get("hook") === "apollo_phone") {
      const { inbound_secret } = await settings(["inbound_secret"]);
      if (url.searchParams.get("k") !== inbound_secret) return json({ error: "Forbidden" }, 403);
      const raw = await req.text();
      let payload: any = {}; try { payload = JSON.parse(raw); } catch {}
      await db.from("awl_settings").upsert({ key: "apollo_phone_last_hook", value: raw.slice(0, 4000) });
      const cid = url.searchParams.get("cid");
      if (cid) await savePhones(cid, collectPhones(payload));
      return json({ ok: true });
    }

    // Resend delivery webhooks (signed with svix)
    if (req.headers.get("svix-id")) {
      const raw = await req.text();
      const { resend_webhook_secret } = await settings(["resend_webhook_secret"]);
      if (!resend_webhook_secret || !(await verifySvix(resend_webhook_secret, req.headers, raw))) return json({ error: "Bad signature" }, 401);
      const ev = JSON.parse(raw);
      const map: Record<string, string> = { "email.delivered": "delivered", "email.opened": "opened", "email.bounced": "bounced", "email.complained": "complained", "email.delivery_delayed": "delayed", "email.clicked": "clicked" };
      const status = map[ev.type];
      const rid = ev?.data?.email_id;
      if (status && rid) {
        const rank: Record<string, number> = { sent: 0, delayed: 1, delivered: 2, opened: 3, clicked: 4, bounced: 5, complained: 5 };
        const { data: cur } = await db.from("awl_messages").select("status").eq("resend_id", rid).maybeSingle();
        if (!cur || (rank[status] ?? 0) >= (rank[cur.status] ?? 0)) {
          await db.from("awl_messages").update({ status, status_at: new Date().toISOString() }).eq("resend_id", rid);
        }
      }
      return json({ ok: true });
    }

    const body = await req.json();
    const { action, token } = body;

    // Inbound mail from the Cloudflare Email Worker
    if (action === "inbound") {
      const { inbound_secret } = await settings(["inbound_secret"]);
      if (!body.secret || body.secret !== inbound_secret) return json({ error: "Forbidden" }, 403);
      const parsed: any = await PostalMime.parse(body.raw ?? "");
      const fromEmail = (parsed.from?.address || body.from || "").toLowerCase();
      const toEmail = (parsed.to?.[0]?.address || body.to || "").toLowerCase();
      const inReplyTo = parsed.inReplyTo || null;
      let prospectId: string | null = null;
      if (inReplyTo) {
        const { data: m } = await db.from("awl_messages").select("prospect_id").eq("message_id", inReplyTo).maybeSingle();
        if (m?.prospect_id) prospectId = m.prospect_id;
      }
      if (!prospectId && fromEmail) {
        const { data: pr } = await db.from("awl_prospects").select("id").ilike("email", fromEmail).maybeSingle();
        if (pr) prospectId = pr.id;
      }
      const text = parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "");
      const { data: row, error } = await db.from("awl_messages").insert({
        prospect_id: prospectId, direction: "in", from_email: fromEmail, to_email: toEmail,
        subject: parsed.subject || "(no subject)", text_body: text.slice(0, 50000), html_body: parsed.html ? String(parsed.html).slice(0, 200000) : null,
        message_id: parsed.messageId || null, in_reply_to: inReplyTo, references_header: parsed.references || null, status: "received",
      }).select("id,job_id").maybeSingle();
      if (error) throw error;
      // attachments: keep the real ones (skip tiny inline signature images), store them, and file them on the job the mail was matched to
      if (row && Array.isArray(parsed.attachments) && parsed.attachments.length) {
        const atts: any[] = []; const filed: string[] = [];
        const guessKind = (n: string) => { const x = n.toLowerCase(); if (/landlord|authori[sz]ation|owner[_ -]?letter/.test(x)) return "landlord"; if (/sealed|approved[_ -]?permit/.test(x)) return "sealed"; if (/permit|application|z\.sap|affidavit|signed/.test(x)) return "permit_package"; if (/licen[sc]e|occupational|tax[_ -]?cert/.test(x)) return "license"; if (/spec/.test(x)) return "spec"; if (/plat|site[_ -]?plan|survey/.test(x)) return "siteplan"; if (/pamphlet|proposal|quote|estimate|invoice/.test(x)) return "pamphlet"; if (/\.(svg|ai|eps)$/.test(x)) return "vector"; return "other"; };
        for (const a of parsed.attachments.slice(0, 20)) {
          try {
            const buf: Uint8Array = a.content instanceof ArrayBuffer ? new Uint8Array(a.content) : (a.content instanceof Uint8Array ? a.content : new Uint8Array(0));
            const type = String(a.mimeType || "application/octet-stream");
            if (!buf.length || buf.length > 25 * 1048576) continue;
            if (a.disposition === "inline" && buf.length < 60000) continue; // signature logos, tracking pixels
            const name = String(a.filename || ("attachment-" + (atts.length + 1) + (type.includes("pdf") ? ".pdf" : type.startsWith("image/") ? "." + (type.split("/")[1] || "png") : ""))).replace(/[^\w.() -]+/g, "_").slice(0, 200);
            const path = "mail/in/" + row.id + "/" + name;
            const up = await db.storage.from("awl-job-files").upload(path, buf, { contentType: type, upsert: true });
            if (up.error) continue;
            atts.push({ name, path, size: buf.length, type });
            if (row.job_id) {
              const kind = guessKind(name);
              const jpath = row.job_id + "/" + kind + "/" + crypto.randomUUID() + "-" + name;
              const cp = await db.storage.from("awl-job-files").copy(path, jpath);
              if (!cp.error) {
                await db.from("awl_job_files").insert({ job_id: row.job_id, kind, name, path: jpath, type, size: buf.length, meta: { from: "email", message_id: row.id, sender: fromEmail } });
                filed.push(kind.replace("_", " ") + ": " + name);
              }
            }
          } catch (_) { /* one bad attachment never blocks the mail */ }
        }
        if (atts.length) await db.from("awl_messages").update({ attachments: atts }).eq("id", row.id);
        if (filed.length && row.job_id) await db.from("awl_job_events").insert({ job_id: row.job_id, text: "Filed from " + fromEmail + "'s email \"" + String(parsed.subject || "").slice(0, 80) + "\": " + filed.join(", ").slice(0, 400) });
      }
      if (prospectId) {
        await db.from("awl_prospects").update({ status: "replied", updated_at: new Date().toISOString() }).eq("id", prospectId).in("status", ["new", "contacted", "skip"]);
        const fromName = parsed.from?.name || null;
        const cid = await upsertContact(prospectId, { email: fromEmail, name: fromName, source: "reply" });
        if (cid) await db.from("awl_contacts").update({ verified: true, corporate: false, verified_at: new Date().toISOString(), verified_how: "replied by email", certainty: "verified" }).eq("id", cid);
      }
      return json({ ok: true, matched: !!prospectId });
    }

    if (action === "auto_enrich") {
      const { inbound_secret } = await settings(["inbound_secret"]);
      if (!body.secret || body.secret !== inbound_secret) return json({ error: "Forbidden" }, 403);
      const keys = await enrichKeys();
      let cfg: any = {}; try { cfg = JSON.parse(keys.auto_enrich || "{}"); } catch {}
      if (!cfg.enabled) return json({ skipped: "disabled" });
      const cats: string[] = (cfg.categories || []).map((c: string) => c.toLowerCase());
      if (!cats.length) return json({ skipped: "no categories" });
      const since = new Date(); since.setUTCHours(0, 0, 0, 0);
      const { count: today } = await db.from("awl_prospects").select("id", { count: "exact", head: true }).gte("enriched_at", since.toISOString());
      const cap = +cfg.daily_cap || 300;
      if ((today ?? 0) >= cap) return json({ skipped: "daily cap", today });
      const { data: rows, error } = await db.from("awl_prospects").select("*").eq("enrich_status", "pending").lt("enrich_attempts", 3).order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      const batch = (rows ?? []).filter(p => cats.includes((p.category || "").toLowerCase())).slice(0, Math.min(+cfg.batch || 2, 3));
      const results: any[] = [];
      for (const p of batch) {
        try { const r = await enrichOne(p, keys, { use_hunter: cfg.use_hunter !== false, use_apollo: cfg.use_apollo !== false }); results.push({ name: p.name, status: r.enrich_status }); }
        catch (e) { await db.from("awl_prospects").update({ enrich_attempts: (p.enrich_attempts || 0) + 1, enrich_note: String((e as any)?.message || e) }).eq("id", p.id); results.push({ name: p.name, error: String((e as any)?.message || e) }); }
      }
      return json({ processed: results.length, today: (today ?? 0) + results.length, results });
    }

    if (action === "auto_sweep") {
      const { inbound_secret, google_places_key } = await settings(["inbound_secret", "google_places_key"]);
      if (!body.secret || body.secret !== inbound_secret) return json({ error: "Forbidden" }, 403);
      if (!google_places_key) return json({ skipped: "no google key" });
      const { data: cells } = await db.from("awl_sweep_cells").select("*, awl_sweeps!inner(id,status,category,query,scope)").eq("status", "pending").lt("attempts", 3).eq("awl_sweeps.status", "running").order("id").limit(5);
      let processed = 0;
      for (const c of cells ?? []) {
        await db.from("awl_sweep_cells").update({ status: "working", attempts: c.attempts + 1 }).eq("id", c.id);
        try {
          const { found: foundAll, requests } = await googleSearchCell(google_places_key, c.phrase, c.awl_sweeps.category || c.awl_sweeps.query, c, 3);
          const found = (c.awl_sweeps.scope === "ga" ? foundAll.filter((f: any) => f.state === "GA") : foundAll).map((f: any) => ({ ...f, site_domain: siteDomain(f.website) }));
          let inserted = 0;
          if (found.length) { const { data } = await db.from("awl_prospects").upsert(found, { onConflict: "place_id", ignoreDuplicates: true }).select("id"); inserted = data?.length ?? 0; }
          let added = 0;
          if (foundAll.length >= 60 && c.depth < 4) {
            const midLat = (c.north + c.south) / 2, midLng = (c.east + c.west) / 2;
            const kids = [[c.south, midLat, c.west, midLng], [c.south, midLat, midLng, c.east], [midLat, c.north, c.west, midLng], [midLat, c.north, midLng, c.east]].map(([s2, n2, w2, e2]) => ({ sweep_id: c.sweep_id, phrase: c.phrase, south: s2, north: n2, west: w2, east: e2, depth: c.depth + 1 }));
            await db.from("awl_sweep_cells").insert(kids); added = 4;
          }
          await db.from("awl_sweep_cells").update({ status: "done", found: found.length }).eq("id", c.id);
          await db.rpc("awl_sweep_bump", { p_sweep: c.sweep_id, p_found: found.length, p_inserted: inserted, p_requests: requests, p_cells_added: added });
        } catch (e) {
          await db.from("awl_sweep_cells").update({ status: c.attempts + 1 >= 3 ? "failed" : "pending", error: String((e as any)?.message || e) }).eq("id", c.id);
        }
        processed++;
      }
      // close out sweeps with nothing left
      const { data: running } = await db.from("awl_sweeps").select("id").eq("status", "running");
      for (const sw of running ?? []) {
        const { count } = await db.from("awl_sweep_cells").select("id", { count: "exact", head: true }).eq("sweep_id", sw.id).in("status", ["pending", "working"]);
        if (!count) await db.from("awl_sweeps").update({ status: "done", finished_at: new Date().toISOString() }).eq("id", sw.id);
      }
      return json({ processed });
    }

    if (action === "login") {
      const { data, error } = await db.rpc("awl_check_login", { p_email: body.email ?? "", p_password: body.password ?? "" });
      if (error) throw error;
      if (!data) return json({ error: "Wrong email or password" }, 401);
      return json({ token: await issueToken(body.email), email: body.email });
    }

    const email = await requireAuth(token);

    if (action === "me") return json({ email });

    if (action === "list") {
      // The page can hold ~40k rows. Load what matters first — anything with an email, a named contact,
      // a status other than new, or sitting in a folder — then fill the rest of the cap newest-first,
      // so sweeps adding thousands of fresh "new" rows never push working leads off the page.
      const CAP = 40000;
      const data: any[] = []; const seen = new Set<string>();
      const take = (rows: any[]) => { for (const r of rows) if (!seen.has(r.id)) { seen.add(r.id); data.push(r); } };
      for (let from = 0; from < 60000; from += 1000) {
        const { data: page, error } = await db.from("awl_prospects").select("*").or("email.not.is.null,contact_name.not.is.null,status.neq.new").order("created_at", { ascending: false }).range(from, from + 999);
        if (error) throw error; take(page ?? []); if (!page || page.length < 1000) break;
      }
      const { data: fitems } = await db.from("awl_folder_items").select("prospect_id");
      const folderIds = [...new Set((fitems ?? []).map((x: any) => x.prospect_id as string))].filter(id => !seen.has(id));
      for (let i = 0; i < folderIds.length; i += 500) {
        const { data: rows, error } = await db.from("awl_prospects").select("*").in("id", folderIds.slice(i, i + 500));
        if (error) throw error; take(rows ?? []);
      }
      for (let from = 0; from < CAP && data.length < CAP; from += 1000) {
        const { data: page, error } = await db.from("awl_prospects").select("*").order("created_at", { ascending: false }).range(from, from + 999);
        if (error) throw error; take(page ?? []); if (!page || page.length < 1000) break;
      }
      const { count: total } = await db.from("awl_prospects").select("id", { count: "exact", head: true });
      const s = await settings(["email_subject", "email_body", "from_email", "reply_to", "attachment_url", "attachment_name", "resend_api_key", "resend_webhook_secret", "google_places_key", "hunter_api_key", "apollo_api_key", "followup_subject", "followup_body", "followup_days", "hidden_categories"]);
      return json({
        prospects: data, total: total ?? data.length, template: {
          subject: s.email_subject, body: s.email_body, from: s.from_email, reply_to: s.reply_to, followup_subject: s.followup_subject, followup_body: s.followup_body, followup_days: s.followup_days, hidden_categories: s.hidden_categories || "[]",
          attachment_url: s.attachment_url, attachment_name: s.attachment_name, has_resend_key: !!s.resend_api_key, has_webhook_secret: !!s.resend_webhook_secret, has_places_key: !!s.google_places_key, has_hunter_key: !!s.hunter_api_key, has_apollo_key: !!s.apollo_api_key,
        },
      });
    }

    if (action === "add") {
      const p = body.prospect ?? {};
      if (!p.name) return json({ error: "Name is required" }, 400);
      if ((!p.lat || !p.lng) && p.address) {
        const g = await geocode([p.address, p.city, p.state || "GA", p.zip].filter(Boolean).join(", "));
        if (g) Object.assign(p, { lat: g.lat, lng: g.lng, city: p.city || g.city, county: p.county || g.county, zip: p.zip || g.zip });
      }
      p.source = p.source || "manual"; p.site_domain = siteDomain(p.website);
      const { data, error } = await db.from("awl_prospects").insert(p).select().single();
      if (error) throw error;
      return json({ prospect: data });
    }

    if (action === "import") {
      const rows = (body.rows ?? []).slice(0, 500);
      const out: any[] = [];
      let geocoded = 0;
      for (const p of rows) {
        if (!p.name) continue;
        if ((!p.lat || !p.lng) && p.address && geocoded < 40) {
          const g = await geocode([p.address, p.city, p.state || "GA", p.zip].filter(Boolean).join(", "));
          geocoded++;
          if (g) Object.assign(p, { lat: g.lat, lng: g.lng, city: p.city || g.city, county: p.county || g.county, zip: p.zip || g.zip });
          await new Promise((r) => setTimeout(r, 1100));
        }
        p.source = p.source || "import"; p.site_domain = siteDomain(p.website);
        out.push(p);
      }
      const { data, error } = await db.from("awl_prospects").upsert(out, { onConflict: "place_id", ignoreDuplicates: true }).select();
      if (error) throw error;
      return json({ inserted: data?.length ?? 0, skipped_geocode: rows.length - geocoded });
    }

    if (action === "update") {
      const fields = { ...body.fields, updated_at: new Date().toISOString() };
      if (fields.status === "contacted" && !fields.contacted_at) fields.contacted_at = new Date().toISOString();
      if ("website" in fields) fields.site_domain = siteDomain(fields.website);
      const { data, error } = await db.from("awl_prospects").update(fields).eq("id", body.id).select().single();
      if (error) throw error;
      return json({ prospect: data });
    }

    if (action === "bulk_status") {
      const fields: any = { status: body.status, updated_at: new Date().toISOString() };
      if (body.status === "contacted") fields.contacted_at = new Date().toISOString();
      const { error } = await db.from("awl_prospects").update(fields).in("id", body.ids ?? []);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "delete") {
      const { error } = await db.from("awl_prospects").delete().in("id", body.ids ?? []);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "save_template") {
      const allowed = ["email_subject", "email_body", "from_email", "reply_to", "attachment_url", "attachment_name", "resend_api_key", "resend_webhook_secret", "google_places_key", "hunter_api_key", "apollo_api_key", "followup_subject", "followup_body", "followup_days", "hidden_categories"];
      const rows = Object.entries(body.values ?? {}).filter(([k, v]) => allowed.includes(k) && typeof v === "string")
        .map(([key, value]) => ({ key, value }));
      if (rows.length) {
        const { error } = await db.from("awl_settings").upsert(rows);
        if (error) throw error;
      }
      return json({ ok: true });
    }

    if (action === "sweep_start") {
      const phrases: string[] = (body.phrases || []).map((x: string) => String(x).trim()).filter(Boolean);
      const cells: any[] = body.cells || [];
      if (!phrases.length || !cells.length) return json({ error: "Nothing to sweep" }, 400);
      const { data: sw, error } = await db.from("awl_sweeps").insert({ query: body.query || phrases[0], category: body.category || null, scope: body.scope || null, cells_total: phrases.length * cells.length }).select().single();
      if (error) throw error;
      const rows: any[] = [];
      for (const ph of phrases) for (const c of cells) rows.push({ sweep_id: sw.id, phrase: ph, south: c.south, north: c.north, west: c.west, east: c.east, depth: 0 });
      for (let i = 0; i < rows.length; i += 500) { const { error: e2 } = await db.from("awl_sweep_cells").insert(rows.slice(i, i + 500)); if (e2) throw e2; }
      return json({ sweep: sw });
    }
    if (action === "sweep_status") {
      const { data } = await db.from("awl_sweeps").select("*").order("created_at", { ascending: false }).limit(10);
      return json({ sweeps: data ?? [] });
    }
    if (action === "sweep_cancel") {
      await db.from("awl_sweeps").update({ status: "cancelled", finished_at: new Date().toISOString() }).eq("id", body.sweep_id);
      await db.from("awl_sweep_cells").update({ status: "cancelled" }).eq("sweep_id", body.sweep_id).eq("status", "pending");
      return json({ ok: true });
    }

    if (action === "usage") {
      const month = new Date(); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0); const m0 = month.toISOString();
      const { data: sw } = await db.from("awl_sweeps").select("requests,created_at");
      const sweepReq = (sw ?? []).reduce((a: number, x: any) => a + (x.requests || 0), 0);
      const sweepReqMonth = (sw ?? []).filter((x: any) => x.created_at >= m0).reduce((a: number, x: any) => a + (x.requests || 0), 0);
      const { count: enriched } = await db.from("awl_prospects").select("id", { count: "exact", head: true }).not("enriched_at", "is", null).not("place_id", "is", null);
      const { count: enrichedMonth } = await db.from("awl_prospects").select("id", { count: "exact", head: true }).gte("enriched_at", m0).not("place_id", "is", null);
      const { count: apolloAll } = await db.from("awl_contacts").select("id", { count: "exact", head: true }).contains("sources", ["apollo"]);
      const { count: apolloMonth } = await db.from("awl_contacts").select("id", { count: "exact", head: true }).contains("sources", ["apollo"]).gte("created_at", m0);
      const { count: phonesMonth } = await db.from("awl_contacts").select("id", { count: "exact", head: true }).eq("phone_status", "found").gte("phone_revealed_at", m0);
      const { count: hunterMonth } = await db.from("awl_prospects").select("id", { count: "exact", head: true }).gte("enriched_at", m0).ilike("notes", "%hunter%");
      const { count: sentMonth } = await db.from("awl_messages").select("id", { count: "exact", head: true }).eq("direction", "out").gte("created_at", m0);
      const { count: sentAll } = await db.from("awl_messages").select("id", { count: "exact", head: true }).eq("direction", "out");
      const { count: prospects } = await db.from("awl_prospects").select("id", { count: "exact", head: true });
      const googleReq = sweepReq + (enriched ?? 0), googleReqMonth = sweepReqMonth + (enrichedMonth ?? 0);
      return json({
        prospects: prospects ?? 0,
        google: { requests: googleReq, requests_month: googleReqMonth, est_usd: +(sweepReq * 0.035 + (enriched ?? 0) * 0.02).toFixed(2), est_usd_month: +(sweepReqMonth * 0.035 + (enrichedMonth ?? 0) * 0.02).toFixed(2), credit: 300 },
        apollo: { credits_month: (apolloMonth ?? 0) + 8 * (phonesMonth ?? 0), credits_all: apolloAll ?? 0, phones_month: phonesMonth ?? 0, plan: 4020 },
        hunter: { lookups_month: hunterMonth ?? 0, plan: 25 },
        resend: { sent_month: sentMonth ?? 0, sent_all: sentAll ?? 0, plan: 3000 },
      });
    }

    if (action === "auto_status") {
      const { auto_enrich } = await settings(["auto_enrich"]);
      let cfg: any = {}; try { cfg = JSON.parse(auto_enrich || "{}"); } catch {}
      const since = new Date(); since.setUTCHours(0, 0, 0, 0);
      const { data: counts } = await db.rpc("awl_enrich_counts");
      const { count: today } = await db.from("awl_prospects").select("id", { count: "exact", head: true }).gte("enriched_at", since.toISOString());
      return json({ config: cfg, counts: counts ?? [], today: today ?? 0 });
    }
    if (action === "auto_save") {
      const cfg = { enabled: !!body.enabled, categories: (body.categories || []).map((c: string) => String(c)), use_hunter: body.use_hunter !== false, use_apollo: body.use_apollo !== false, daily_cap: Math.max(10, Math.min(2000, +body.daily_cap || 300)), batch: 2 };
      const { error } = await db.from("awl_settings").upsert({ key: "auto_enrich", value: JSON.stringify(cfg) });
      if (error) throw error;
      if (body.requeue) await db.from("awl_prospects").update({ enrich_status: "pending", enrich_attempts: 0 }).in("enrich_status", ["no_email", "no_site"]).in("category", cfg.categories);
      return json({ ok: true, config: cfg });
    }

    if (action === "snapshot") {
      const { data: p, error } = await db.from("awl_prospects").select("*").eq("id", body.id).single();
      if (error) throw error;
      const upd: any = {};
      if (!p.snapshot_at || body.refresh) {
        const keys = await settings(["google_places_key"]);
        // one line about what they do, in order of preference:
        //   Google's editorial summary -> a specific Google type ("Electrical contractor in Marietta.")
        //   -> the website's own meta description -> a generic Google type -> the category
        let typeLine = "", typeGeneric = false;
        if (keys.google_places_key && p.place_id) {
          try {
            const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(p.place_id)}?fields=editorialSummary,rating,userRatingCount,regularOpeningHours,primaryTypeDisplayName`, { headers: { "X-Goog-Api-Key": keys.google_places_key, "X-Goog-FieldMask": "editorialSummary,rating,userRatingCount,regularOpeningHours,primaryTypeDisplayName" } });
            const d = await r.json().catch(() => ({}));
            if (r.ok) {
              if (d.editorialSummary?.text) upd.summary = d.editorialSummary.text;
              if (d.rating) upd.rating = d.rating; if (d.userRatingCount) upd.reviews = d.userRatingCount;
              if (d.regularOpeningHours?.weekdayDescriptions) upd.hours = d.regularOpeningHours.weekdayDescriptions.join("; ");
              const t = String(d.primaryTypeDisplayName?.text || "").trim();
              if (t) { typeLine = `${t}${p.city ? " in " + p.city : ""}.`; typeGeneric = GENERIC_TYPE.test(t); }
            }
          } catch {}
        }
        if (!upd.summary && typeLine && !typeGeneric) upd.summary = typeLine;
        if (!upd.summary && p.website) {
          const html = await grab(/^https?:/.test(p.website) ? p.website : "https://" + p.website);
          const meta = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']{20,400})["']/i) || html.match(/<meta[^>]+content=["']([^"']{20,400})["'][^>]+(?:name|property)=["'](?:description|og:description)["']/i);
          if (meta) { let t = meta[1].replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim(); const first = t.split(/(?<=[.!?])\s/)[0]; upd.summary = (first.length > 30 ? first : t).slice(0, 220); }
        }
        if (!upd.summary && typeLine) upd.summary = typeLine;
        if (!upd.summary) upd.summary = `${p.category || "Business"}${p.city ? " in " + p.city : ""}; no description published.`;
        upd.snapshot_at = new Date().toISOString();
        await db.from("awl_prospects").update(upd).eq("id", p.id);
      }
      const { data: contacts } = await db.from("awl_contacts").select("*").eq("prospect_id", p.id).eq("corporate", false).order("is_primary", { ascending: false }).order("verified", { ascending: false });
      const { data: msgs } = await db.from("awl_messages").select("id,direction,subject,status,created_at,to_email,from_email").eq("prospect_id", p.id).order("created_at", { ascending: false }).limit(20);
      return json({ prospect: { ...p, ...upd }, contacts: contacts ?? [], messages: msgs ?? [] });
    }

    if (action === "contacts") {
      const { data, error } = await db.from("awl_contacts").select("*").eq("prospect_id", body.prospect_id).eq("corporate", false).order("is_primary", { ascending: false }).order("verified", { ascending: false }).order("created_at");
      if (error) throw error; return json({ contacts: data ?? [] });
    }
    if (action === "contacts_all") {
      const data: any[] = [];
      for (let from = 0; from < 40000; from += 1000) {
        const { data: page, error } = await db.from("awl_contacts").select("id,prospect_id,name,title,email,phone,certainty,verified,is_primary,sources,phone_status").eq("corporate", false).order("created_at").range(from, from + 999);
        if (error) throw error; data.push(...(page ?? [])); if (!page || page.length < 1000) break;
      }
      return json({ contacts: data });
    }
    if (action === "apollo_phone") {
      const { apollo_api_key, inbound_secret } = await settings(["apollo_api_key", "inbound_secret"]);
      if (!apollo_api_key) return json({ error: "No Apollo API key saved." }, 400);
      const { data: c, error } = await db.from("awl_contacts").select("*").eq("id", body.contact_id).single();
      if (error) throw error;
      if (c.corporate) return json({ error: "This person works at corporate, not this location." }, 400);
      if (!c.name && !c.apollo_id && !c.linkedin) return json({ error: "Apollo needs a name or LinkedIn profile to look up a phone." }, 400);
      const { data: p } = await db.from("awl_prospects").select("name,website,site_domain").eq("id", c.prospect_id).single();
      const match: any = { reveal_personal_emails: false };
      if (c.apollo_id) match.id = c.apollo_id;
      if (c.linkedin) match.linkedin_url = c.linkedin;
      if (c.email && !GENERIC_RE.test(c.email)) match.email = c.email;
      if (c.name) { const parts = String(c.name).trim().split(/\s+/); match.first_name = parts[0]; if (parts.length > 1) match.last_name = parts.slice(1).join(" "); }
      const dom = p?.site_domain || siteDomain(p?.website);
      if (dom && !PLATFORMS.has(dom)) match.domain = dom; else if (p?.name) match.organization_name = p.name;
      const hook = `${FN_URL}?hook=apollo_phone&k=${encodeURIComponent(inbound_secret)}&cid=${encodeURIComponent(c.id)}`;
      const r = await fetch(`https://api.apollo.io/api/v1/people/match?reveal_phone_number=true&webhook_url=${encodeURIComponent(hook)}`, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": apollo_api_key, "Cache-Control": "no-cache" }, body: JSON.stringify(match) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: d?.error || d?.message || `Apollo error ${r.status}` }, 400);
      if (!d?.person) { await db.from("awl_contacts").update({ phone_status: "none", phone_requested_at: new Date().toISOString() }).eq("id", c.id); return json({ status: "none", message: "Apollo couldn't match this person, so no credits were used." }); }
      const upd: any = { phone_status: "requested", phone_requested_at: new Date().toISOString(), apollo_id: d.person.id || c.apollo_id };
      await db.from("awl_contacts").update(upd).eq("id", c.id);
      const now = collectPhones(d.person.phone_numbers || []);
      if (now.length) { const s = await savePhones(c.id, now); return json({ status: "found", phone: s?.phone }); }
      return json({ status: "requested", message: "Apollo is looking up the number; it usually arrives within a few minutes." });
    }
    if (action === "contact_save") {
      const c = body.contact || {};
      if (c.id) {
        const { data, error } = await db.from("awl_contacts").update({ name: c.name || null, title: c.title || null, email: c.email ? String(c.email).toLowerCase() : null, phone: c.phone || null, linkedin: c.linkedin || null, notes: c.notes || null, updated_at: new Date().toISOString() }).eq("id", c.id).select().single();
        if (error) throw error;
        if (data.is_primary) await setPrimary(data.prospect_id, data.id);
        return json({ contact: data });
      }
      const id = await upsertContact(body.prospect_id, { name: c.name, title: c.title, email: c.email, phone: c.phone, linkedin: c.linkedin, source: "manual" });
      if (id) await db.from("awl_contacts").update({ corporate: false }).eq("id", id);
      if (body.make_primary && id) await setPrimary(body.prospect_id, id);
      const { data } = await db.from("awl_contacts").select("*").eq("id", id).single();
      return json({ contact: data });
    }
    if (action === "contact_primary") { const c = await setPrimary(body.prospect_id, body.contact_id); return json({ contact: c }); }
    if (action === "contact_verify") {
      const { data, error } = await db.from("awl_contacts").update({ verified: !!body.verified, corporate: false, verified_at: body.verified ? new Date().toISOString() : null, verified_how: body.verified ? (body.how || "spoke on the phone") : null, certainty: body.verified ? "verified" : "single", updated_at: new Date().toISOString() }).eq("id", body.contact_id).select().single();
      if (error) throw error; return json({ contact: data });
    }
    if (action === "contact_delete") { const { error } = await db.from("awl_contacts").delete().eq("id", body.contact_id); if (error) throw error; return json({ ok: true }); }

    if (action === "folders") {
      const { data: folders, error } = await db.from("awl_folders").select("*").order("created_at");
      if (error) throw error;
      const { data: items, error: e2 } = await db.from("awl_folder_items").select("*");
      if (e2) throw e2;
      return json({ folders, items });
    }
    if (action === "folder_create") {
      const name = String(body.name || "").trim(); if (!name) return json({ error: "Give the folder a name" }, 400);
      const { data, error } = await db.from("awl_folders").insert({ name }).select().single();
      if (error) throw error;
      if (body.ids?.length) await db.from("awl_folder_items").upsert((body.ids as string[]).map(pid => ({ folder_id: data.id, prospect_id: pid })), { onConflict: "folder_id,prospect_id", ignoreDuplicates: true });
      return json({ folder: data });
    }
    if (action === "folder_rename") {
      const { error } = await db.from("awl_folders").update({ name: String(body.name || "").trim() }).eq("id", body.folder_id);
      if (error) throw error; return json({ ok: true });
    }
    if (action === "folder_delete") {
      const { error } = await db.from("awl_folders").delete().eq("id", body.folder_id);
      if (error) throw error; return json({ ok: true });
    }
    if (action === "folder_add") {
      const rows = (body.ids as string[] ?? []).map(pid => ({ folder_id: body.folder_id, prospect_id: pid }));
      if (rows.length) { const { error } = await db.from("awl_folder_items").upsert(rows, { onConflict: "folder_id,prospect_id", ignoreDuplicates: true }); if (error) throw error; }
      return json({ ok: true });
    }
    if (action === "folder_remove") {
      const { error } = await db.from("awl_folder_items").delete().eq("folder_id", body.folder_id).in("prospect_id", body.ids ?? []);
      if (error) throw error; return json({ ok: true });
    }
    if (action === "folder_done") {
      const { error } = await db.from("awl_folder_items").update({ done: !!body.done, done_at: body.done ? new Date().toISOString() : null }).eq("folder_id", body.folder_id).in("prospect_id", body.ids ?? []);
      if (error) throw error; return json({ ok: true });
    }

    /* ---- Pawn shops tab (its own table, Tucker + Covington only) ---- */
    if (action === "pawn_list") {
      const { data, error } = await db.from("awl_pawn").select("*").order("area").order("name");
      if (error) throw error;
      const s = await settings(["pawn_places_key", "google_places_key"]);
      return json({ shops: data ?? [], has_key: !!s.pawn_places_key, has_main_key: !!s.google_places_key });
    }
    if (action === "pawn_key_save") {
      const { error } = await db.from("awl_settings").upsert({ key: "pawn_places_key", value: String(body.key || "").trim() });
      if (error) throw error; return json({ ok: true });
    }
    if (action === "pawn_update") {
      const fields: any = { updated_at: new Date().toISOString() };
      if (typeof body.status === "string") fields.status = body.status;
      if (typeof body.notes === "string") fields.notes = body.notes;
      const { data, error } = await db.from("awl_pawn").update(fields).eq("id", body.id).select().single();
      if (error) throw error; return json({ shop: data });
    }
    if (action === "pawn_search") {
      const s = await settings(["pawn_places_key", "google_places_key"]);
      const key = s.pawn_places_key || s.google_places_key;
      if (!key) return json({ error: "Paste a Google Maps API key in the Pawn shops tab first." }, 400);
      const areas = body.area && PAWN_AREAS[body.area] ? [body.area] : Object.keys(PAWN_AREAS);
      const phrases = ["pawn shop", "pawn and jewelry", "pawn"];
      const mask = "places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.addressComponents,places.businessStatus,places.rating,places.userRatingCount,places.regularOpeningHours,places.types,nextPageToken";
      const rows = new Map<string, any>(); let requests = 0, outside = 0, notPawn = 0, gerr = "";
      outer: for (const area of areas) {
        const b = PAWN_AREAS[area];
        for (const phrase of phrases) {
          const req0: any = { textQuery: `${phrase} in ${area}, GA`, pageSize: 20, locationRestriction: { rectangle: { low: { latitude: b.south, longitude: b.west }, high: { latitude: b.north, longitude: b.east } } } };
          let tok: string | undefined; let page = 0;
          do {
            const r = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": mask }, body: JSON.stringify(tok ? { ...req0, pageToken: tok } : req0) });
            requests++;
            const d = await r.json().catch(() => ({}));
            if (!r.ok) { gerr = d?.error?.message || `Google error ${r.status}`; break outer; }
            for (const pl of d.places ?? []) {
              if (pl.businessStatus && pl.businessStatus !== "OPERATIONAL") continue;
              if (rows.has(pl.id)) continue;
              const comp = (t: string) => (pl.addressComponents ?? []).find((c: any) => (c.types ?? []).includes(t));
              const city = comp("locality")?.longText || null, zip = comp("postal_code")?.longText || null;
              const inArea = city ? city.toLowerCase() === area.toLowerCase() : (!!zip && b.zips.includes(zip));
              if (!inArea) { outside++; continue; }
              const name = pl.displayName?.text || "Unknown";
              const isPawn = /pawn/i.test(name) || (pl.types || []).some((t: string) => /pawn/i.test(t));
              if (!isPawn && phrase !== "pawn shop") { notPawn++; continue; }
              rows.set(pl.id, {
                place_id: pl.id, name, area, city, zip,
                address: [comp("street_number")?.longText, comp("route")?.longText].filter(Boolean).join(" ") || (pl.formattedAddress || "").split(",")[0] || null,
                lat: pl.location?.latitude, lng: pl.location?.longitude,
                phone: pl.nationalPhoneNumber || null, website: pl.websiteUri ? pl.websiteUri.replace(/\?.*$/, "") : null,
                rating: pl.rating ?? null, reviews: pl.userRatingCount ?? null,
                hours: pl.regularOpeningHours?.weekdayDescriptions ? pl.regularOpeningHours.weekdayDescriptions.join("; ") : null,
                updated_at: new Date().toISOString(),
              });
            }
            tok = d.nextPageToken; page++;
          } while (tok && page < 3);
        }
      }
      let saved = 0;
      if (rows.size) { const { data, error } = await db.from("awl_pawn").upsert([...rows.values()], { onConflict: "place_id" }).select("id"); if (error) throw error; saved = data?.length ?? 0; }
      return json({ found: rows.size, saved, outside, not_pawn: notPawn, requests, google_error: gerr || undefined, key_used: s.pawn_places_key ? "pawn" : "main" });
    }

    if (action === "threads") {
      const data: any[] = [];
      for (let from = 0; from < 20000; from += 1000) {
        const { data: page, error } = await db.from("awl_messages").select("id,prospect_id,direction,from_email,to_email,subject,text_body,status,status_at,is_read,created_at,message_id,in_reply_to").order("created_at", { ascending: false }).range(from, from + 999);
        if (error) throw error; data.push(...(page ?? [])); if (!page || page.length < 1000) break;
      }
      return json({ messages: data });
    }

    if (action === "message") {
      const { data, error } = await db.from("awl_messages").select("*").eq("id", body.id).single();
      if (error) throw error;
      if (!data.is_read) await db.from("awl_messages").update({ is_read: true }).eq("id", body.id);
      return json({ message: data });
    }

    if (action === "link_messages") {
      const { error } = await db.from("awl_messages").update({ prospect_id: body.prospect_id }).in("id", body.ids ?? []);
      if (error) throw error;
      await db.from("awl_prospects").update({ status: "replied", updated_at: new Date().toISOString() }).eq("id", body.prospect_id).in("status", ["new", "contacted", "skip"]);
      return json({ ok: true });
    }

    if (action === "mark_read") {
      const { error } = await db.from("awl_messages").update({ is_read: true }).in("id", body.ids ?? []);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "reply") {
      const s = await settings(["resend_api_key", "from_email", "reply_to"]);
      if (!s.resend_api_key) return json({ error: "No Resend API key saved yet. Add it under Email settings." }, 400);
      const { data: p, error: pe } = await db.from("awl_prospects").select("*").eq("id", body.prospect_id).single();
      if (pe) throw pe;
      const to = body.to || p.email;
      if (!to) return json({ error: "No email address for this prospect" }, 400);
      const headers: Record<string, string> = {};
      if (body.in_reply_to) { headers["In-Reply-To"] = body.in_reply_to; headers["References"] = body.in_reply_to; }
      const target = { ...p, email: to };
      const rid = await sendOne(s.resend_api_key, s.from_email, s.reply_to, target, body.subject ?? "", body.body ?? "", null, headers);
      const { data: msg, error } = await db.from("awl_messages").insert({ prospect_id: p.id, direction: "out", from_email: s.from_email, to_email: to, subject: render(body.subject ?? "", target), text_body: render(body.body ?? "", target), resend_id: rid, in_reply_to: body.in_reply_to || null, status: "sent", is_read: true }).select().single();
      if (error) throw error;
      await db.from("awl_prospects").update({ last_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", p.id);
      return json({ message: msg });
    }

    if (action === "discover") {
      const { google_places_key } = await settings(["google_places_key"]);
      if (!google_places_key) return json({ error: "No Google Places key saved. Add it under Email settings." }, 400);
      const query = String(body.query || "").trim();
      if (!query) return json({ error: "Enter what to search for, like \"electrical contractors\"." }, 400);
      const pages = Math.min(5, Math.max(1, +body.pages || 3));
      const req: any = { textQuery: query, pageSize: 20 };
      if (body.bounds) req.locationRestriction = { rectangle: { low: { latitude: body.bounds.south, longitude: body.bounds.west }, high: { latitude: body.bounds.north, longitude: body.bounds.east } } };
      else req.locationBias = { circle: { center: { latitude: body.lat ?? 33.854, longitude: body.lng ?? -84.217 }, radius: Math.min(50000, Math.max(500, (body.radius_mi || 10) * 1609.34)) } };
      const found: any[] = []; let token: string | undefined; let page = 0; let gerr = "";
      do {
        const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": google_places_key, "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.addressComponents,places.businessStatus,nextPageToken" },
          body: JSON.stringify(token ? { ...req, pageToken: token } : req),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { gerr = d?.error?.message || `Google error ${r.status}`; break; }
        for (const pl of d.places ?? []) {
          if (pl.businessStatus && pl.businessStatus !== "OPERATIONAL") continue;
          const comp = (type: string) => (pl.addressComponents ?? []).find((c: any) => (c.types ?? []).includes(type));
          const num = comp("street_number")?.longText, route = comp("route")?.longText;
          const county = (comp("administrative_area_level_2")?.longText || "").replace(/ County$/i, "");
          const website = pl.websiteUri ? pl.websiteUri.replace(/\?.*$/, "") : null;
          found.push({
            name: pl.displayName?.text || "Unknown", category: body.category || query, place_id: pl.id,
            address: [num, route].filter(Boolean).join(" ") || (pl.formattedAddress || "").split(",")[0] || null,
            city: comp("locality")?.longText || comp("sublocality")?.longText || null,
            county: county || null, state: comp("administrative_area_level_1")?.shortText || "GA", zip: comp("postal_code")?.longText || null,
            lat: pl.location?.latitude, lng: pl.location?.longitude,
            phone: pl.nationalPhoneNumber || null, website, site_domain: siteDomain(website), source: "google",
          });
        }
        token = d.nextPageToken; page++;
      } while (token && page < pages);
      let inserted = 0;
      if (found.length) {
        const { data, error } = await db.from("awl_prospects").upsert(found, { onConflict: "place_id", ignoreDuplicates: true }).select("id");
        if (error) throw error;
        inserted = data?.length ?? 0;
      }
      return json({ found: found.length, inserted, google_error: gerr || undefined });
    }

    if (action === "apollo_discover") {
      const { apollo_api_key, google_places_key } = await settings(["apollo_api_key", "google_places_key"]);
      if (!apollo_api_key) return json({ error: "No Apollo API key saved. Add it under Email settings." }, 400);
      const query = String(body.query || "").trim(); if (!query) return json({ error: "Enter what to search for" }, 400);
      const location = body.location || "Atlanta, Georgia, United States";
      const pages = Math.min(5, Math.max(1, +body.pages || 2));
      const found: any[] = [];
      for (let page = 1; page <= pages; page++) {
        const d = await apollo("mixed_companies/search", apollo_api_key, { q_organization_keyword_tags: [query], organization_locations: [location], per_page: 100, page, organization_num_employees_ranges: body.sizes || undefined });
        const orgs: any[] = d?.organizations ?? d?.accounts ?? [];
        for (const o of orgs) {
          if (!o.name) continue;
          const website = o.website_url || (o.primary_domain ? "https://" + o.primary_domain : null);
          found.push({ name: o.name, category: body.category || query, website, site_domain: siteDomain(website), phone: o.phone || o.sanitized_phone || null, city: o.city || null, state: o.state === "Georgia" ? "GA" : (o.state || "GA"), zip: o.postal_code || null, address: o.street_address || null, employees: o.estimated_num_employees || null, linkedin: o.linkedin_url || null, source: "apollo", place_id: null as string | null, lat: null as number | null, lng: null as number | null });
        }
        if (orgs.length < 100) break;
      }
      // place each one on the map via Google so it gets a pin + place_id (dedupes with Google pulls)
      let placed = 0;
      if (google_places_key) {
        for (const f of found) {
          try {
            const r = await fetch("https://places.googleapis.com/v1/places:searchText", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": google_places_key, "X-Goog-FieldMask": "places.id,places.location,places.formattedAddress,places.addressComponents" }, body: JSON.stringify({ textQuery: f.name + " " + (f.city || "") + " GA", pageSize: 1, locationBias: { circle: { center: { latitude: 33.854, longitude: -84.217 }, radius: 80000 } } }) });
            const d = await r.json().catch(() => ({}));
            const pl = d.places?.[0];
            if (pl) { f.place_id = pl.id; f.lat = pl.location?.latitude; f.lng = pl.location?.longitude; const comp = (t: string) => (pl.addressComponents ?? []).find((c: any) => (c.types ?? []).includes(t)); f.address = f.address || [comp("street_number")?.longText, comp("route")?.longText].filter(Boolean).join(" ") || null; f.city = f.city || comp("locality")?.longText || null; f.zip = f.zip || comp("postal_code")?.longText || null; const county = (comp("administrative_area_level_2")?.longText || "").replace(/ County$/i, ""); if (county) (f as any).county = county; placed++; }
          } catch {}
        }
      }
      let inserted = 0;
      const withPid = found.filter(f => f.place_id), without = found.filter(f => !f.place_id);
      if (withPid.length) { const { data, error } = await db.from("awl_prospects").upsert(withPid, { onConflict: "place_id", ignoreDuplicates: true }).select("id"); if (error) throw error; inserted += data?.length ?? 0; }
      for (const f of without) {
        const { data: dup } = await db.from("awl_prospects").select("id").ilike("name", f.name).limit(1);
        if (dup?.length) continue;
        const { error } = await db.from("awl_prospects").insert(f); if (!error) inserted++;
      }
      return json({ found: found.length, placed, inserted });
    }

    if (action === "enrich") {
      const keys = await enrichKeys();
      const ids: string[] = (body.ids ?? []).slice(0, 3);
      const { data: rows, error } = await db.from("awl_prospects").select("*").in("id", ids);
      if (error) throw error;
      const results: any[] = [];
      for (const p of rows ?? []) {
        try { results.push(await enrichOne(p, keys, { use_hunter: body.use_hunter !== false, use_apollo: body.use_apollo !== false, force_apollo: !!body.force_apollo })); }
        catch (e) { await db.from("awl_prospects").update({ enrich_attempts: (p.enrich_attempts || 0) + 1, enrich_note: String((e as any)?.message || e) }).eq("id", p.id); results.push({ id: p.id, name: p.name, ok: false, error: String((e as any)?.message || e) }); }
      }
      return json({ results, has_key: !!keys.google_places_key });
    }

    if (action === "send") {
      const s = await settings(["resend_api_key", "from_email", "reply_to", "attachment_url", "attachment_name"]);
      if (!s.resend_api_key) return json({ error: "No Resend API key saved yet. Add it under Email settings." }, 400);
      const ids: string[] = body.ids ?? [];
      const { data: rows, error } = await db.from("awl_prospects").select("*").in("id", ids);
      if (error) throw error;
      let attachment: any = null;
      if (body.attach !== false && s.attachment_url) {
        const r = await fetch(s.attachment_url);
        if (r.ok) {
          const buf = new Uint8Array(await r.arrayBuffer());
          let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          attachment = { filename: s.attachment_name || "catalog.pdf", content: btoa(bin) };
        }
      }
      const subject = body.subject ?? "", text = body.body ?? "";
      const results: any[] = [];
      for (const p of rows ?? []) {
        if (!p.email) { results.push({ id: p.id, name: p.name, ok: false, error: "No email on file" }); continue; }
        try {
          const pid = await sendOne(s.resend_api_key, s.from_email, s.reply_to, p, subject, text, attachment);
          await db.from("awl_sends").insert({ prospect_id: p.id, to_email: p.email, subject: render(subject, p), status: "sent", provider_id: pid });
          await db.from("awl_messages").insert({ prospect_id: p.id, direction: "out", from_email: s.from_email, to_email: p.email, subject: render(subject, p), text_body: render(text, p), resend_id: pid, status: "sent", is_read: true, in_reply_to: body.kind === "followup" ? "followup" : null });
          await db.from("awl_prospects").update({ status: "contacted", contacted_at: p.contacted_at ?? new Date().toISOString(), last_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", p.id);
          results.push({ id: p.id, name: p.name, ok: true });
        } catch (e) {
          await db.from("awl_sends").insert({ prospect_id: p.id, to_email: p.email, subject, status: "failed", error: String(e.message || e) });
          results.push({ id: p.id, name: p.name, ok: false, error: String(e.message || e) });
        }
        await new Promise((r) => setTimeout(r, 600));
      }
      return json({ results });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    const msg = String((e as any)?.message || e);
    const status = /sign in|Session|Not signed/.test(msg) ? 401 : 500;
    return json({ error: msg }, status);
  }
});
